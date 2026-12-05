#pragma once
#include "PluginProcessor.h"
#include "EnkerliWebView.h"
#include "FileExport.h"
#include "FileImport.h"
#include "RuntimeInfo.h"
#include "BinaryDataWebUI.h"

// The editor is the page plus its bridge. Events from the page:
//   uiReady                       → answer with "state" (the session's page state, or null)
//   enkerliSetClip {…, keep}      → play a clip; keep = the chosen version (saved with the session)
//   enkerliClearClip              → nothing chosen: silence, and nothing saved
//   enkerliState <json>           → the page's state, for the session
//   enkerliSaveFile / OpenFile    → native dialogs (a WebView can't download)
//   consortAudition {on, bpm}    → an audition starts/stops (with the host, else its own clock)
//   consortWaitForHost {on}      → auditions wait for the host's Play instead of their own clock
//   consortFreeRun {on, bpm}     → play without the host's transport (recording over the chords)
//   consortRecord {on, bpm}      → a recording starts: the free clock restarts
// Events to the page (10 Hz): "transport" {bpm, playing, beat, audition}, "runtime",
// "consortCapture" {events: [{beat, note, velocity, on}]}, and "fileOpened".
class ConsortEditor : public juce::AudioProcessorEditor,
                       private juce::Timer
{
public:
    explicit ConsortEditor (ConsortProcessor& p)
        : juce::AudioProcessorEditor (p),
          proc (p),
          web (
              { { "/index.html", { BinaryData::index_html, BinaryData::index_htmlSize, "text/html; charset=utf-8" } } },
              {
                  { "uiReady", [this] (const juce::var&) { pageReady = true; web.emit ("state", proc.loadUiState()); } },
                  { "enkerliSetClip", [this] (const juce::var& v) { proc.applyClip (v); } },
                  { "enkerliClearClip", [this] (const juce::var&) { proc.clearClip(); } },
                  { "enkerliState", [this] (const juce::var& v) { proc.storeUiState (v); } },
                  { "enkerliSaveFile", [this] (const juce::var& v) { saveFile (v); } },
                  { "enkerliOpenFile", [this] (const juce::var& v) { openFile (v); } },
                  { "consortFreeRun", [this] (const juce::var& v) {
                        proc.setFreeRun (static_cast<bool> (v.getProperty ("on", false)),
                                         static_cast<double> (v.getProperty ("bpm", 0.0))); } },
                  { "consortAudition", [this] (const juce::var& v) {
                        proc.setAudition (static_cast<bool> (v.getProperty ("on", false)),
                                          static_cast<double> (v.getProperty ("bpm", 0.0))); } },
                  { "consortWaitForHost", [this] (const juce::var& v) {
                        proc.setWaitForHost (static_cast<bool> (v.getProperty ("on", false))); } },
                  { "consortRecord", [this] (const juce::var& v) {
                        proc.setRecording (static_cast<bool> (v.getProperty ("on", false)),
                                           static_cast<double> (v.getProperty ("bpm", 0.0))); } },
              })
    {
        addAndMakeVisible (web);
        web.start();
        setSize (980, 760);
        setResizable (true, true);
        startTimerHz (10);
    }

    ~ConsortEditor() override
    {
        // An audition plays on with the window closed (its clock is the
        // processor's; the host's Stop ends a free-running one, and the page
        // offers Stop when it opens again). Free run is only for recording over
        // the chords, which the page holds: that ends with it.
        proc.setFreeRun (false, 0.0);
    }

    void resized() override { web.setBounds (getLocalBounds()); }

private:
    void saveFile (const juce::var& v)
    {
        const auto name = v.getProperty ("name", "export.bin").toString()
                              .replaceCharacters ("/\\:", "---");
        juce::MemoryOutputStream decoded;
        if (! juce::Base64::convertFromBase64 (decoded, v.getProperty ("b64", "").toString()))
            return;
        enkerli::exportBytes (*this, name, decoded.getMemoryBlock());
    }

    void openFile (const juce::var& v)
    {
        const auto patterns = v.getProperty ("patterns", "*").toString();
        enkerli::importFile (*this, patterns,
            [this] (const juce::String& fileName, const juce::MemoryBlock& bytes)
            {
                auto* obj = new juce::DynamicObject();
                obj->setProperty ("name", fileName);
                obj->setProperty ("b64", juce::Base64::toBase64 (bytes.getData(), bytes.getSize()));
                web.emit ("fileOpened", juce::var (obj));
            });
    }

    void timerCallback() override
    {
        if (! pageReady)
            return;
        auto* t = new juce::DynamicObject();
        t->setProperty ("bpm", proc.transport.getBpm());
        t->setProperty ("playing", proc.transport.isPlaying());
        t->setProperty ("beat", proc.scheduler.getClipBeat());
        t->setProperty ("audition", proc.auditionState());
        web.emit ("transport", juce::var (t));

        if (++runtimeTick % 20 == 0) // every ~2 s
            web.emit ("runtime", enkerli::RuntimeInfo::snapshot (proc));

        proc.drainCaptured (captured);
        if (! captured.empty())
        {
            juce::Array<juce::var> arr;
            for (const auto& c : captured)
            {
                auto* n = new juce::DynamicObject();
                n->setProperty ("beat", c.beat);
                n->setProperty ("note", c.note);
                n->setProperty ("velocity", c.velocity);
                n->setProperty ("on", c.on);
                arr.add (juce::var (n));
            }
            auto* obj = new juce::DynamicObject();
            obj->setProperty ("events", arr);
            web.emit ("consortCapture", juce::var (obj));
        }
    }

    ConsortProcessor& proc;
    enkerli::BridgedWebView web;
    bool pageReady = false;
    int runtimeTick = 0;
    std::vector<ConsortProcessor::Captured> captured;
};

inline juce::AudioProcessorEditor* ConsortProcessor::createEditor()
{
    return new ConsortEditor (*this);
}
