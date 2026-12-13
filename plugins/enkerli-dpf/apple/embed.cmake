# enkerli-dpf: a plugin's page as a C array, built into the binary.
#
#   cmake -DIN=index.html -DOUT=twirl_page.c -DNAME=twirl -P embed.cmake
#
# makes `const unsigned char twirl_page_html[]` (with a trailing 0, so it is
# also a C string) and `const unsigned int twirl_page_html_len` (without it).
# enkerli_dpf_embed_page() in EnkerliDpf.cmake runs this at build time.
if(NOT NAME)
    message(FATAL_ERROR "embed.cmake needs -DNAME=<prefix> (twirl, consort, gloriarp…)")
endif()
file(READ "${IN}" hex HEX)
string(LENGTH "${hex}" n)
math(EXPR len "${n} / 2")
string(REGEX REPLACE "([0-9a-f][0-9a-f])" "0x\\1," bytes "${hex}")
file(WRITE "${OUT}" "/* Generated from ${IN}: ${NAME}'s page, built in. */\nconst unsigned char ${NAME}_page_html[] = {${bytes}0x00};\nconst unsigned int ${NAME}_page_html_len = ${len};\n")
