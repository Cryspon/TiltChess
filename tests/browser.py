"""Exercise the main game flows against a local server or standalone export."""
import sys
import os
from playwright.sync_api import sync_playwright, expect


def exercise(page):
    click = page.click

    def move(start, end):
        for square in (start, end):
            click(f'#board [data-square="{square}"]')

    def tutorial():
        click('#open-rules')
        expect(page.locator('#rules p').first).to_be_in_viewport()
        expect(page.locator('#example-boards .mini')).to_have_count(2)
        expect(page.locator('#rules details')).to_have_count(5)
        expect(page.locator('#notation summary')).to_have_text('Zugnotation')
        expect(page.locator('#rules strong').filter(has_text='Rechts kippen')).to_have_count(1)
        click('#tutorial')

    tutorial()
    move(18, 13)
    click('#proceed')
    click('#back')
    tutorial()
    expect(page.locator('#step')).to_have_text('Schritt 1 von 4')
    move(18, 13)
    click('#proceed')

    # Changing board colors must preserve an open preview.
    click('.pad [data-dir=right]')
    click('#more')
    click('#game-settings')
    click('[data-value=walnut]')
    click('#close')
    expect(page.locator('#confirm')).to_be_enabled()
    click('#confirm')
    expect(page.locator('#status')).to_contain_text('vom Brett gefallen')
    click('#proceed')
    expect(page.locator('#status strong')).to_have_text('Ohne Kippen')
    move(3, 7)
    click('#skip')
    expect(page.locator('#status')).to_contain_text('a4')
    move(4, 20)
    click('#skip')
    expect(page.locator('#stage')).to_have_text('Schachmatt!')
    click('#proceed')
    click('.pad [data-dir=up]')
    expect(page.locator('#promotion-dialog')).to_be_hidden()
    click('#confirm')
    click('#promotion-choices [data-role=N]')
    click('#proceed')
    expect(page.locator('#score')).to_have_text('0 von 25 gelöst')

    click('#choices button:first-child')
    expect(page.locator('#board [data-square]')).to_have_count(25)
    click('#more')
    click('#toggle-sensor')
    click('#more')
    expect(page.locator('#toggle-sensor')).to_have_text('Neigung ausschalten')
    click('#toggle-sensor')
    # Press near the edge, release outside and return without pressing.
    square = page.locator('[data-square="9"]')
    square.scroll_into_view_if_needed()
    box = square.bounding_box()
    x = box['x'] + box['width'] - 2
    y = box['y'] + box['height'] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 10, y)
    page.mouse.up()
    page.mouse.move(x - 20, y)
    expect(page.locator('.drag')).to_have_count(0)
    click('#more')
    click('#reset')
    # Puzzle one has a unique solution. Previewing a tilt must not count as a turn.
    expect(page.locator('#status')).to_be_empty()
    for level in range(1, 5):
        click('#hint')
        if level < 4:
            expect(page.locator('#hint')).to_have_text(f'Nächster Tipp ({level + 1}/4)')
    expect(page.locator('#status strong').first).to_have_text('Tipp 4 von 4')
    click('#hint')
    expect(page.locator('#status')).to_be_empty()
    page.locator('[data-square="7"]').drag_to(page.locator('[data-square="8"]'))
    click('.pad [data-dir=left]')
    click('#confirm')
    expect(page.locator('#stage')).to_have_text('Weiß am Zug')
    move(23, 12)
    click('.pad [data-dir=left]')
    click('#confirm')
    expect(page.locator('#stage')).to_have_text('Schachmatt!')
    expect(page.locator('#milestone')).to_contain_text('1 von 25')
    click('#view-record')
    expect(page.locator('#steps button')).to_have_count(4)
    expect(page.locator('#step-name')).to_contain_text('Nach links gekippt')
    expect(page.locator('#history .legend')).to_have_count(0)
    click('#prev-step')
    expect(page.locator('#steps button').nth(2)).to_have_attribute('aria-pressed', 'true')
    click('#next-step')
    expect(page.locator('#next-step')).to_be_disabled()
    click('#close')
    click('#back')
    expect(page.locator('#score')).to_have_text('1 von 25 gelöst')
    click('#list-back')

    # The position with a black knight on c5 loses it when tilted up.
    click('#open-list')
    click('#choices button:nth-child(11)')
    move(7, 9)
    click('.pad [data-dir=up]')
    expect(page.locator('#status')).to_contain_text('fällt vom Brett')
    click('#confirm')
    note = page.locator('#status .visually-hidden')
    expect(note).to_contain_text('Schwarzer Springer')
    expect(note).to_have_css('clip-path', 'inset(50%)')
    click('#back')
    click('#list-back')

    # Leave the game before Black replies.
    tutorial()
    click('#practice-next')
    click('#practice-next')
    move(3, 7)
    click('#skip')
    click('#back')
    page.wait_for_timeout(650)
    expect(page.locator('#home')).to_be_visible()


def keyboard_turn(page):
    page.click('#open-list')
    page.click('#choices button:first-child')
    for selector in ('[data-square="7"]', '[data-square="8"]', '.pad [data-dir=left]', '#confirm'):
        page.locator(selector).press('Enter')
    expect(page.locator('#stage')).to_have_text('Weiß am Zug')
    expect(page.locator('#board .movable').first).to_be_focused()
    page.click('#back')
    page.click('#list-back')


def feedback_and_reset(page):
    page.click('#gear')
    page.click('[data-value=light]')
    page.click('[data-panel=effects]')
    sound = page.locator('[data-flag=sound]')
    sound.hover()
    page.mouse.down()
    expect(sound).to_have_css('background-color', 'rgba(0, 0, 0, 0)')
    expect(sound).to_have_css('transform', 'none')
    page.mouse.up()
    expect(sound).to_have_attribute('aria-checked', 'true')
    page.click('[data-panel=data-panel]')
    values = page.locator('#default-values')
    expect(values).to_be_hidden()
    page.click('#defaults')
    expect(values.locator('dd')).to_have_text(['Dunkel', 'Turnier', 'Classic', '20°', 'Aus', 'Wie im System'])
    page.click('#keep')
    expect(sound).to_have_attribute('aria-checked', 'true')
    page.click('#forget')
    expect(values).to_be_hidden()
    page.click('#keep')
    page.click('#defaults')
    page.click('#apply-reset')
    expect(sound).to_have_attribute('aria-checked', 'false')
    expect(page.locator('#completed-count')).to_have_text('Ein Rätsel gelöst.')
    expect(page.locator('[data-value=dark]')).to_have_attribute('aria-pressed', 'true')
    page.click('#close')


def designs(page):
    page.click('#gear')
    for mode in ('light', 'dark'):
        page.click(f'[data-value="{mode}"]')
        for board in page.locator('[data-pref=board] button').all():
            board.click()
            expect(board).to_have_attribute('aria-pressed', 'true')
            for pieces in page.locator('[data-pref=pieces] button').all():
                pieces.click()
                expect(pieces).to_have_attribute('aria-pressed', 'true')
                page.wait_for_function("""() => {
                    const images = Array.from(document.querySelectorAll('#sample img'));
                    return images.length === 12 && images.every(i => i.complete && i.naturalWidth);
                }""")
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.click('#close')


def sync_and_offline(page, url):
    # A second tab on the same origin must observe the reset.
    other = page.context.new_page()
    other.goto(url)
    other.click('#open-list')
    expect(other.locator('#score')).to_have_text('1 von 25 gelöst')
    page.click('#gear')
    page.click('[data-panel="data-panel"]')
    page.click('#forget')
    page.click('#apply-reset')
    expect(other.locator('#score')).to_have_text('0 von 25 gelöst')
    page.click('#close')
    other.evaluate('navigator.serviceWorker.ready.then(() => true)')
    page.context.set_offline(True)
    try:
        other.reload()
        other.click('#open-list')
        expect(other.locator('#choices button')).to_have_count(25)
        other.click('#choices button:first-child')
        expect(other.locator('#board .square')).to_have_count(25)
    finally:
        page.context.set_offline(False)
        other.close()


def assert_picker_position(page, square):
    """The picker starts at the promotion square and stays inside the board."""
    picker = page.locator('#promotion-dialog')
    expect(picker).to_be_visible()
    target = page.locator(f'[data-square="{square}"]').bounding_box()
    menu = picker.bounding_box()
    board = page.locator('#board').bounding_box()
    assert abs(menu['x'] - target['x']) < 1
    assert abs(menu['y'] - target['y']) < 1
    assert menu['height'] <= board['height'] + 1
    expect(page.locator('#promotion-cancel')).to_be_in_viewport(ratio=0.99)


def promotions(page):
    """Test cancellation, underpromotion by capture and promotion by tilt."""
    page.click('#open-list')
    page.click('#choices button:nth-child(12)')
    page.click('[data-square="8"]')
    page.click('[data-square="4"]')
    expect(page.locator('#promotion-dialog')).to_be_visible()
    assert_picker_position(page, 4)
    page.click('#promotion-cancel')
    expect(page.locator('[data-square="8"] img')).to_have_attribute('data-piece', 'P')
    page.click('[data-square="4"]')
    page.click('#promotion-choices [data-role=R]')
    expect(page.locator('[data-square="4"] img')).to_have_attribute('data-piece', 'R')
    page.click('.pad [data-dir=left]')
    page.click('#confirm')
    expect(page.locator('#stage')).to_have_text('Weiß am Zug')
    page.click('[data-square="3"]')
    page.click('[data-square="0"]')
    page.click('#skip')
    expect(page.locator('#stage')).to_have_text('Schachmatt!')
    page.click('#back')
    page.click('#choices button:nth-child(15)')
    page.click('[data-square="16"]')
    page.click('[data-square="21"]')
    page.click('.pad [data-dir=right]')
    page.click('#confirm')
    expect(page.locator('#stage')).to_have_text('Weiß am Zug')
    page.click('[data-square="13"]')
    page.click('[data-square="8"]')
    page.click('.pad [data-dir=up]')
    expect(page.locator('#promotion-dialog')).to_be_hidden()
    page.click('#confirm')
    assert_picker_position(page, 3)
    page.keyboard.press('Escape')
    expect(page.locator('#promotion-dialog')).to_be_hidden()
    expect(page.locator('#confirm')).to_be_enabled()
    page.click('#confirm')
    page.click('#promotion-choices [data-role=N]')
    expect(page.locator('#stage')).to_have_text('Schachmatt!')


def new_pawn_motifs(page):
    """Complete the pawn blockade, promotion sacrifice and underpromotion."""
    def open_puzzle(number):
        page.click(f'#choices button:nth-child({number})')

    def move(start, end):
        page.click(f'[data-square="{start}"]')
        page.click(f'[data-square="{end}"]')

    def tilt(direction):
        page.click(f'.pad [data-dir={direction}]')
        page.click('#confirm')

    open_puzzle(17)
    move(3, 12)
    page.click('#skip')
    expect(page.locator('#stage')).to_have_text('Weiß am Zug')
    move(12, 3)
    tilt('left')
    expect(page.locator('#stage')).to_have_text('Schachmatt!')
    page.click('#back')

    open_puzzle(24)
    move(0, 6)
    page.click('.pad [data-dir=up]')
    expect(page.locator('#promotion-dialog')).to_be_hidden()
    page.click('#confirm')
    page.click('#promotion-choices [data-role=Q]')
    expect(page.locator('#stage')).to_have_text('Weiß am Zug')
    expect(page.locator('[data-square="3"] img')).to_have_attribute('data-piece', 'k')
    move(12, 7)
    tilt('right')
    expect(page.locator('#stage')).to_have_text('Schachmatt!')
    page.click('#back')

    open_puzzle(25)
    move(24, 22)
    tilt('up')
    expect(page.locator('#stage')).to_have_text('Weiß am Zug')
    move(4, 8)
    page.click('.pad [data-dir=up]')
    expect(page.locator('#promotion-dialog')).to_be_hidden()
    page.click('#confirm')
    page.click('#promotion-choices [data-role=N]')
    expect(page.locator('#stage')).to_have_text('Schachmatt!')


def run(url):
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        for width, height in [(390, 844), (1366, 768)]:
            context = browser.new_context(viewport=dict(width=width, height=height))
            page = context.new_page()
            page.set_default_timeout(3000)
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            # Simulate permission here. The sensor tests cover calibration and readings.
            page.add_init_script('window.DeviceOrientationEvent = class {}')
            page.goto(url)
            exercise(page)
            keyboard_turn(page)
            feedback_and_reset(page)
            if width == 390:
                designs(page)
                if url.startswith(('http://localhost', 'http://127.0.0.1')):
                    sync_and_offline(page, url)
            # Use an isolated page context so promotion tests cannot inherit progress.
            promotion_page = browser.new_page(viewport=dict(width=width, height=height))
            promotion_page.on('pageerror', lambda error: errors.append(str(error)))
            promotion_page.goto(url)
            promotions(promotion_page)
            promotion_page.click('#back')
            new_pawn_motifs(promotion_page)
            promotion_page.close()
            assert not errors, errors
            context.close()
            print(f'{width} × {height} OK')
        browser.close()


if __name__ == '__main__':
    run(sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/')
