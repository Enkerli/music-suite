# Consort's page as a C array (cmake -DIN=index.html -DOUT=consort_page.c -P embed.cmake).
file(READ "${IN}" hex HEX)
string(LENGTH "${hex}" n)
math(EXPR len "${n} / 2")
string(REGEX REPLACE "([0-9a-f][0-9a-f])" "0x\\1," bytes "${hex}")
file(WRITE "${OUT}" "/* Generated from ${IN}: Consort's page, built in. */\nconst unsigned char consort_page_html[] = {${bytes}0x00};\nconst unsigned int consort_page_html_len = ${len};\n")
