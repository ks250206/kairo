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
        page.wait_for_function("""() => {
            const status = document.querySelector('#status');
            return status.className === 'error' || status.textContent.includes('解析完了');
        }""", timeout=65000)
        assert "解析完了" in page.locator("#status").text_content(), page.locator("#status").text_content()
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
    page.select_option("#example", "cascade")
    done()
    baseline = float(page.locator("#reading").text_content().split()[0])
    assert 0.8 < baseline < 0.84
    page.click("#openSheet")
    assert page.locator("#deleteSheet").is_disabled()
    assert page.locator("#type option[value=X]").is_disabled()
    page.fill("#value", "2k")
    page.click("#run")
    done()
    assert float(page.locator("#reading").text_content().split()[0]) < baseline
    page.click("#code")
    source = page.input_value("#deck")
    assert source.count(".subckt lowpass ") == 1 and source.count(" lowpass\n") == 3
    assert "R1 pin_in pin_out 2k" in source
    page.click("#diagram")
    page.click("#undo")
    assert page.input_value("#value") == "1k"
    page.click("#redo")
    assert page.input_value("#value") == "2k"
    with page.expect_download() as saved:
        page.click("#save")
    page.once("dialog", lambda d: d.accept("cell2"))
    page.click("#createSheet")
    page.select_option("#type", "X")
    page.click("#add")
    assert page.input_value("#polarity") == "lowpass"
    page.select_option("#sheet", "1")
    assert page.locator("#type option[value=X]").is_disabled()
    page.set_input_files("#file", {"name": "stage.json", "mimeType": "application/json",
                                  "buffer": saved.value.path().read_bytes()})
    page.wait_for_function("document.querySelector('#sheet').options.length===2")
    assert page.input_value("#value") == "2k"
    page.select_option("#sheet", "0")
    assert page.locator('[data-id="X2"]').is_visible()
    page.fill("#params", "r=3k")
    page.click("#openSheet")
    page.fill("#defaults", "r=1k")
    page.fill("#value", "{r}")
    page.click("#run")
    done()
    page.select_option("#instance", "X2")
    page.click("#pick")
    page.click('[data-id="R1"] rect')
    assert "x2.r1" in page.locator("#legend").text_content().lower()
    page.click("#pick")
    page.click('[data-port="P1:0"]')
    assert "v(n3)" in page.locator("#legend").text_content().lower()
    page.once("dialog", lambda d: d.accept("REF"))
    page.click("#addPin")
    page.select_option("#sheet", "0")
    assert page.locator('[data-port="X1:2"]').is_visible()
    for x in ["X1", "X2"]:
        page.click(f'[data-port="{x}:2"]')
        page.click('[data-port="G1:0"]')
    page.click("#code")
    deck = page.input_value("#deck")
    assert "pin_in pin_out pin_ref params: r=1k" in deck
    assert "X1 in n3 0 lowpass r=3k" in deck
    page.click("#run")
    done()
    page.click("#diagram")
    page.select_option("#sheet", "1")
    page.once("dialog", lambda d: d.accept())
    page.click("#remove")
    page.select_option("#sheet", "0")
    assert not page.locator('[data-port="X1:2"]').count()
    page.click("#run")
    done()

    page.select_option("#example", "sine")
    done()
    page.select_option("#trace", "1")
    page.locator("#cursor").press("Home")
    page.locator("#cursorB").press("End")
    measurements = page.locator("#measure").text_content()
    print(measurements)
    assert "1000 Hz" in measurements and "0.005 s" in measurements
    assert abs(float(measurements.split("RMS ")[1].split()[0]) - 2**-0.5) < 0.001
    page.locator("#cursor").press("ArrowRight")
    page.click("#zoomRange")
    assert page.get_attribute("#cursor", "min") == "1"
    page.click("#zoomAll")
    assert page.get_attribute("#cursor", "min") == "0"

    initial = page.get_attribute("#board", "viewBox")
    page.click("#larger")
    assert initial != page.get_attribute("#board", "viewBox")
    page.click("#fit")
    page.click('[data-id="C1"] rect', modifiers=["Shift"])
    page.click("#copy")
    page.click("#paste")
    assert page.locator('[data-wire]').count() == 5
    assert page.locator('[data-id="R2"]').is_visible()
    page.click("#remove")
    assert page.locator('[data-wire]').count() == 4
    page.click("#add")
    page.click('[data-port="R2:0"]')
    # Horizontal SVG paths have zero bounding-box height.
    point = page.locator('[data-wire="0"]').evaluate("""path=>{
        const p=path.getPointAtLength(path.getTotalLength()/2).matrixTransform(path.getScreenCTM());
        return [p.x,p.y];
    }""")
    page.mouse.click(*point)
    assert page.locator('[data-port="J1:0"]').is_visible()
    page.click('[data-port="R2:1"]')
    page.click('[data-port="G1:0"]')
    page.click("#code")
    assert "R2 in 0 1k" in page.input_value("#deck")
    page.click("#diagram")
    for width in [375, 320]:
        page.set_viewport_size({"width": width, "height": 940})
        assert page.evaluate("document.documentElement.scrollWidth") <= width
    assert not errors, errors
    print("Studio interaction checks OK")


def run(url):
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which("google-chrome") or shutil.which("chromium"))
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
