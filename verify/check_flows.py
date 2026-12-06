#!/usr/bin/env python3
"""功能级校验：不只看「点了不报错」，而是断言点击后的界面状态。

覆盖用户真正会走的路：识图、截图、报告、开始/结束记录、视图切换、
历史进入、Agent 提问、插件搜索与安装、主题切换、设置保存、移动端布局。
"""
import os
import sys
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('BASE', 'http://127.0.0.1:8899/')
OUTDIR = os.path.join(os.path.dirname(__file__), 'screens')
os.makedirs(OUTDIR, exist_ok=True)

passed, failed = [], []


def check(name, fn):
    try:
        fn()
        passed.append(name)
        print(f'  ✓ {name}')
    except Exception as e:
        failed.append((name, str(e).split('\n')[0]))
        print(f'  ✗ {name} — {str(e).split(chr(10))[0]}')


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
        ctx.on('dialog', lambda d: d.accept('这是一段补录的课堂转写'))
        pg = ctx.new_page()
        pg.set_default_timeout(8000)
        popups = []
        ctx.on('page', lambda x: popups.append(x))

        def reset():
            pg.request.post(BASE + '__mock/reset')
            pg.request.post(BASE + '__mock/onboarded', data={'on': True})
            pg.goto(BASE, wait_until='domcontentloaded')
            pg.wait_for_selector('#app')
            pg.wait_for_timeout(1200)

        reset()

        # 1. 识图：按钮 → 弹窗 → 结果
        def t_shot():
            pg.click('#btn-shot')
            pg.wait_for_selector('.shot-card', timeout=6000)
            pg.wait_for_selector('#shot-ocr-wrap', timeout=6000)
            assert '荷塘' in pg.inner_text('#shot-title'), pg.inner_text('#shot-title')
            assert pg.locator('#shot-points li').count() == 3
            assert '田田' in (pg.locator('#shot-ocr').text_content() or '')
            pg.click('#shot-close')
            pg.wait_for_timeout(300)
            assert pg.locator('#shot-modal').count() == 0
        check('识图：弹窗展示识别文字与要点，关闭后消失', t_shot)

        # 2. 截图 → toast
        def t_capture():
            pg.click('#btn-capture')
            pg.wait_for_selector('.toast', timeout=4000)
            assert '已截取' in pg.inner_text('.toast')
        check('截图：立即截图并提示', t_capture)

        # 3. 报告 → 新窗口
        def t_report():
            before = len(popups)
            pg.click('#btn-report')
            pg.wait_for_selector('.toast:has-text("报告已生成")', timeout=5000)
            pg.wait_for_timeout(500)
            assert len(popups) > before, '没有打开报告窗口'
            assert any('report-file' in (x.url or '') for x in popups), '新窗口没有跳到报告地址'
        check('报告：生成并打开 PDF', t_report)

        # 4. 视图切换
        def t_views():
            pg.click('#view-switch button[data-view="history"]')
            pg.wait_for_timeout(300)
            assert pg.locator('#view-history').is_visible()
            assert pg.locator('.hist-card').count() == 5
            pg.click('#view-switch button[data-view="timetable"]')
            pg.wait_for_timeout(300)
            assert pg.locator('#view-timetable').is_visible()
            assert pg.locator('.tl-table tr').count() == 3
            pg.click('#view-switch button[data-view="live"]')
            pg.wait_for_timeout(300)
            assert pg.locator('#view-live').is_visible()
        check('视图切换：历史 5 条、课表 3 节、回到实录', t_views)

        # 5. 历史卡片 → 打开该课堂
        def t_history_open():
            pg.click('#view-switch button[data-view="history"]')
            pg.wait_for_timeout(400)
            pg.locator('.hist-card').nth(1).click()
            pg.wait_for_timeout(900)
            assert pg.locator('#view-live').is_visible()
            assert '圆锥曲线' in pg.inner_text('#page-title')
        check('历史：点卡片进入对应课堂', t_history_open)

        # 6. 底部 Agent 提问
        def t_ask():
            reset()
            pg.fill('#ask-input', '这节课的重点是什么？')
            pg.click('#btn-ask')
            pg.wait_for_timeout(1200)
            assert 'mock 的回答' in pg.inner_text('#chat-thread')
        check('课堂助手：提问后出现回答', t_ask)

        # 7. Agent 页提问与建议
        def t_agent():
            reset()
            pg.click('.rail-item[data-page="agent"]')
            pg.wait_for_timeout(700)
            pg.click('#agent-suggest button')
            pg.wait_for_timeout(1300)
            assert '情感线索' in pg.inner_text('#agent-thread')
        check('Agent 页：建议问题得到回答', t_agent)

        # 8. 插件搜索 + tab
        def t_plugins():
            reset()
            pg.click('.rail-item[data-page="plugins"]')
            pg.wait_for_timeout(1600)
            assert pg.locator('#pl-list .store-row').count() == 3
            pg.fill('#pl-search', '思维')
            pg.wait_for_timeout(800)
            assert pg.locator('#pl-list .store-row').count() == 1
            pg.click('#pl-tabs button[data-tab="installed"]')
            pg.wait_for_timeout(500)
            assert pg.locator('.skill-edit').count() == 0
            pg.locator('#pl-list button:has-text("编辑")').first.click()
            pg.wait_for_timeout(300)
            assert pg.locator('.skill-edit').count() == 1
        check('插件：搜索过滤、切换已安装、展开提示词编辑', t_plugins)

        # 9. 主题应用
        def t_themes():
            reset()
            pg.click('#btn-settings')
            pg.wait_for_timeout(600)
            pg.click('#drawer-tabs button[data-tab="appearance"]')
            pg.wait_for_timeout(500)
            pg.locator('[data-theme="graphite"]').click()
            pg.wait_for_timeout(700)
            assert pg.get_attribute('html', 'data-theme') == 'graphite'
            pg.locator('[data-ui-style="dsh"]').click()
            pg.wait_for_timeout(700)
            assert pg.get_attribute('html', 'data-ui') == 'dsh'
            assert 'DSH' in pg.inner_text('#style-switch .active')
        check('外观：主题与 DSH 骨架立即生效', t_themes)

        # 10. 设置保存
        def t_save():
            pg.click('#drawer-tabs button[data-tab="model"]')
            pg.wait_for_timeout(400)
            pg.fill('#f-base', 'https://api.example.com/v1')
            pg.click('#drawer-save')
            pg.wait_for_timeout(900)
            assert '已保存' in pg.inner_text('#drawer-saved')
        check('设置：保存后回写并显示时间', t_save)

        # 11. 语音模式切换
        def t_asr():
            pg.click('#drawer-tabs button[data-tab="asr"]')
            pg.wait_for_timeout(400)
            pg.select_option('#f-asrmode', 'api')
            pg.wait_for_timeout(300)
            assert pg.locator('#f-asr-api').is_visible()
            assert pg.locator('#f-asr-local').count() == 0
            pg.select_option('#f-asrmode', 'local')
            pg.wait_for_timeout(500)
            assert pg.locator('#asr-panel').is_visible()
        check('语音：本地/接口模式切换显示对应面板', t_asr)

        # 12. 关闭设置后 Esc
        def t_esc():
            pg.keyboard.press('Escape')
            pg.wait_for_timeout(400)
            assert pg.locator('#drawer').count() == 0
        check('设置：Esc 关闭抽屉', t_esc)

        # 13. 侧栏收拢
        def t_rail():
            reset()
            pg.click('#rail-toggle')
            pg.wait_for_timeout(400)
            assert 'rail-collapsed' in pg.get_attribute('#app', 'class')
            pg.click('#rail-toggle')
            pg.wait_for_timeout(400)
            assert 'rail-collapsed' not in pg.get_attribute('#app', 'class')
        check('侧栏：收拢与展开', t_rail)

        # 14. 移动端
        def t_mobile():
            m = ctx.new_page()
            m.set_viewport_size({'width': 390, 'height': 844})
            m.goto(BASE, wait_until='domcontentloaded')
            m.wait_for_selector('#app')
            m.wait_for_timeout(1200)
            overflow = m.evaluate('document.documentElement.scrollWidth - window.innerWidth')
            assert overflow <= 1, f'横向溢出 {overflow}px'
            assert m.locator('.topbar').is_visible()
            assert m.locator('.inspector').is_hidden()
            m.screenshot(path=os.path.join(OUTDIR, 'mobile-home.png'), full_page=False)
            m.click('#rail-toggle')
            m.wait_for_timeout(300)
            m.screenshot(path=os.path.join(OUTDIR, 'mobile-rail.png'), full_page=False)
            m.close()
        check('移动端：390px 无横向溢出、检查器隐藏', t_mobile)

        # 15. onboarding
        def t_onboard():
            pg.request.post(BASE + '__mock/onboarded', data={'on': False})
            pg.goto(BASE, wait_until='domcontentloaded')
            pg.wait_for_selector('#onboarding')
            pg.click('#ob-next-1')
            pg.wait_for_timeout(400)
            pg.click('#ob-next-2')
            pg.wait_for_timeout(800)
            assert pg.locator('#env-list .env-row').count() == 4
            pg.click('#ob-finish')
            pg.wait_for_selector('#app', timeout=6000)
        check('引导：三步走完进入主界面', t_onboard)

        # 16. 设置面板：居中、左导航、标题跟随
        def t_modal():
            reset()
            pg.click('#btn-settings')
            pg.wait_for_selector('#drawer')
            pg.wait_for_timeout(600)
            box = pg.locator('#drawer').bounding_box()
            assert 900 <= box['width'] <= 1010, f"面板宽 {box['width']}"
            cx = box['x'] + box['width'] / 2
            cy = box['y'] + box['height'] / 2
            assert abs(cx - 720) <= 4, f'水平未居中 {cx}'
            assert abs(cy - 450) <= 4, f'垂直未居中 {cy}'
            assert pg.locator('#drawer-tabs .nav-item').count() == 10
            pg.click('#drawer-tabs button[data-tab="about"]')
            pg.wait_for_timeout(900)
            assert '关于' in pg.inner_text('#settings-title')
            # 选中镜片要跟到当前项
            lens = pg.locator('.nav-lens').bounding_box()
            item = pg.locator('#drawer-tabs button[data-tab="about"]').bounding_box()
            assert abs(lens['y'] - item['y']) <= 1, '镜片没有跟随'
        check('设置：居中面板、左导航与滑移镜片', t_modal)

        # 17. 自定义背景：上传图片 → 应用 → 保存后仍在 → 移除
        def t_background():
            pg.click('#drawer-tabs button[data-tab="appearance"]')
            pg.wait_for_timeout(400)
            pg.set_input_files('#bg-file', os.path.join(os.path.dirname(__file__), 'assets', 'p1.png'))
            pg.wait_for_timeout(1400)
            assert pg.get_attribute('html', 'data-bg') == 'image', pg.get_attribute('html', 'data-bg')
            assert pg.locator('.backdrop-media').count() == 1
            assert pg.locator('#bg-preview img').count() == 1
            pg.click('#drawer-save')
            pg.wait_for_timeout(900)
            pg.reload(wait_until='domcontentloaded')
            pg.wait_for_selector('#app')
            pg.wait_for_timeout(1400)
            assert pg.get_attribute('html', 'data-bg') == 'image'
            pg.click('#btn-settings')
            pg.wait_for_timeout(500)
            pg.click('#drawer-tabs button[data-tab="appearance"]')
            pg.wait_for_timeout(400)
            pg.click('#bg-remove')
            pg.wait_for_timeout(700)
            assert pg.get_attribute('html', 'data-bg') == 'solid'
        check('背景：图片上传、持久化与移除', t_background)

        # 18. 液态交互：高光跟随 + 按压弹簧
        def t_liquid():
            pg.click('#drawer-close')
            pg.wait_for_timeout(400)
            btn = pg.locator('.topbar .btn').first
            box = btn.bounding_box()
            pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
            pg.wait_for_timeout(260)
            lx = btn.evaluate("el => el.style.getPropertyValue('--lx')")
            assert lx, '没有写入高光坐标'
            assert btn.evaluate("el => el.classList.contains('liquid-hover')")
            pg.mouse.down()
            pg.wait_for_timeout(120)
            anims = btn.evaluate('el => el.getAnimations().length')
            assert anims >= 1, '按压没有弹簧动画'
            pg.mouse.up()
        check('液态：指针高光与按压弹簧', t_liquid)

        # 19. OCR 强制 CPU：开关可点、测试结果标 CPU、保存后回写
        def t_ocr_cpu():
            reset()
            pg.click('#btn-settings')
            pg.wait_for_selector('#drawer')
            pg.wait_for_timeout(400)
            pg.click('#drawer-tabs button[data-tab="capture"]')
            pg.wait_for_timeout(400)
            assert pg.locator('#f-ocrcpu').count() == 1, '缺少强制 CPU 开关'
            pg.click('label.switch:has(#f-ocrcpu)')
            pg.wait_for_timeout(200)
            assert pg.locator('#f-ocrcpu').is_checked()
            pg.click('#f-ocrtest')
            pg.wait_for_timeout(1200)
            txt = pg.inner_text('#f-ocr-result')
            assert 'CPU' in txt, txt[:80]
            pg.click('#drawer-save')
            pg.wait_for_timeout(900)
            cfg = pg.evaluate("fetch('/api/bootstrap').then(r=>r.json()).then(d=>d.config.config.ocr)")
            assert cfg.get('forceCpu') is True, cfg

        check('OCR：强制 CPU 开关与识别测试', t_ocr_cpu)

        # 收尾截图
        reset()
        pg.screenshot(path=os.path.join(OUTDIR, 'flow-home.png'))
        browser.close()

    print(f'\n通过 {len(passed)} 项，失败 {len(failed)} 项')
    for n, e in failed:
        print(f'  ✗ {n}: {e}')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(run())
