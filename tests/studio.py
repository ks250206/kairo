"""Optional Chromium smoke test. Build docs/engine.mjs first with sh web/build.sh."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
from threading import Thread

from playwright.sync_api import sync_playwright


def verify(page, url):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)

    def done():
        page.locator("#status", has_text="解析完了").wait_for()
        print(page.locator("#status").text_content(), page.locator("#reading").text_content())

    done()
    assert page.locator("#plot polyline").count() == 2
    page.click("#pick")
    page.click('[data-port="V1:0"]')
    assert page.locator("#reading").text_content() == "5 V"
    page.click("#pick")
    page.click('[data-id="R1"] rect')
    assert " A" in page.locator("#reading").text_content()
    page.select_option("#standard", "iec")
    page.click("#add")
    page.click("#undo")
    assert page.locator('[data-id="R2"]').count() == 0
    page.click("#redo")
    assert page.locator('[data-id="R2"]').count() == 1
    page.click("#rotate")
    for pin in [0, 1]:
        page.click(f'[data-port="R2:{pin}"]')
        page.click(f'[data-port="R1:{pin}"]')
    page.click("#code")
    assert "R2 in out 1k" in page.input_value("#deck")
    for example in ["mos", "bjt", "amp", "line", "filter"]:
        page.select_option("#example", example)
        done()
        if example in ["mos", "bjt"]:
            page.select_option("#view", "xy")
            page.select_option("#other", "1")
            assert "V(in)" in page.locator("#coord").text_content()
        if example in ["amp", "filter"]:
            page.select_option("#view", "bode")
            assert page.locator("#phase polyline").is_visible()
            page.select_option("#view", "time")
            assert not page.locator("#phase").is_visible()
            page.select_option("#view", "bode")
    for width in [375, 320]:
        page.set_viewport_size({"width": width, "height": 940})
        assert page.evaluate("document.documentElement.scrollWidth") <= width
    assert not errors, errors
    print("Studio interaction checks OK")


def run(url):
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which("chromium"))
        verify(browser.new_page(viewport={"width": 1360, "height": 980}), url)
        browser.close()


if __name__ == "__main__":
    if len(sys.argv) > 1:
        run(sys.argv[1])
    else:
        directory = Path(__file__).resolve().parents[1] / "docs"
        handler = partial(SimpleHTTPRequestHandler, directory=str(directory))
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                run(f"http://127.0.0.1:{server.server_port}/studio.html")
            finally:
                server.shutdown()
