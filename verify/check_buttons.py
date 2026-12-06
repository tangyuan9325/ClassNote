#!/usr/bin/env python3
"""逐个点击校验：遍历每个页面的每个可交互元素，检查是否有异常。

判定「可用」= 点击不抛错 + 没有 console error / pageerror + 没有 4xx/5xx 请求。
每个用例都重载页面并重新导航，避免前一次点击改变后续元素顺序。
"""
import json
import os
import sys
from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

BASE = os.environ.get('BASE', 'http://127.0.0.1:8899/')
OUT = os.path.join(os.path.dirname(__file__), 'button-report.json')
SHOT = os.path.join(os.path.dirname(__file__), 'screens')
os.makedirs(SHOT, exist_ok=True)

IGNORE_CONSOLE = (
    'favicon',
    'Failed to load resource: the server responded with a status of 404',
)


class Case:
    def __init__(self, page):
        self.page = page
        self.errors = []

    def start(self):
        self.errors = []
        self.page.on('console', self._console)
        self.page.on('pageerror', self._pageerror)
        self.page.on('response', self._response)

    def _console(self, msg):
        if msg.type != 'error':
            return
        text = msg.text
        if any(x in text for x in IGNORE_CONSOLE):
            return
        self.errors.append('console: ' + text)

    def _pageerror(self, exc):
        self.errors.append('pageerror: ' + str(exc))

    def _response(self, res):
        if res.status >= 400 and '/api/' in res.url:
            self.errors.append(f'http {res.status}: {res.url}')

    def stop(self):
        self.page.remove_listener('console', self._console)
        self.page.remove_listener('pageerror', self._pageerror)
        self.page.remove_listener('response', self._response)


def wait_ready(pg, onboarding=False):
    pg.wait_for_timeout(450)
    if not onboarding:
        try:
            pg.wait_for_selector('#app', timeout=4000)
        except PWTimeout:
            pass
    pg.wait_for_timeout(250)


def nav_home_view(view):
    def f(pg):
        if view == 'live':
            return
        pg.click(f'#view-switch button[data-view="{view}"]')
    return f


def nav_page(page_id):
    def f(pg):
        pg.click(f'.rail-item[data-page="{page_id}"]')
    return f


def nav_settings(tab):
    def f(pg):
        pg.click('#btn-settings')
        pg.wait_for_timeout(500)
        pg.click(f'#drawer-tabs button[data-tab="{tab}"]')
        pg.wait_for_timeout(500)
    return f


def nav_shot(pg):
    pg.click('#btn-shot')
    pg.wait_for_selector('#shot-modal', timeout=5000)
    pg.wait_for_timeout(900)


def nav_onboard(step):
    def f(pg):
        if step >= 2:
            pg.click('#ob-next-1')
            pg.wait_for_timeout(400)
        if step >= 3:
            pg.click('#ob-next-2')
            pg.wait_for_timeout(450)
    return f


SCOPES = [
    ('首页 · 课堂实录', 'body', lambda pg: None, False, '#app'),
    ('首页 · 历史', '#view-history', nav_home_view('history'), False, '#app'),
    ('首页 · 课表', '#view-timetable', nav_home_view('timetable'), False, '#app'),
    ('Agent 页', '#view-agent', nav_page('agent'), False, '#app'),
    ('插件商城', '#view-plugins', nav_page('plugins'), False, '#app'),
    ('主题商店', '#view-themes', nav_page('themes'), False, '#app'),
    ('识图弹窗', '.shot-card', nav_shot, False, '#shot-modal'),
]

for tab in ['model', 'asr', 'capture', 'lesson', 'integrations', 'appearance', 'access', 'notify', 'agent', 'about']:
    SCOPES.append((f'设置 · {tab}', '.drawer', nav_settings(tab), False, '#drawer'))

for step in (1, 2, 3):
    SCOPES.append((f'引导 · 第 {step} 步', '.onboarding', nav_onboard(step), True, '#onboarding'))


def click_targets(pg, scope_sel):
    """返回当前作用域里可点击的元素选择器列表（顺序稳定）。"""
    return pg.locator(
        f'{scope_sel} button:not([disabled]):visible, '
        f'{scope_sel} select:visible, '
        f'{scope_sel} input[type="checkbox"]:visible, '
        f'{scope_sel} input[type="color"]:visible'
    )


def label_of(loc):
    try:
        txt = (loc.inner_text(timeout=800) or '').strip().replace('\n', ' ')
    except Exception:
        txt = ''
    if not txt:
        try:
            txt = loc.get_attribute('id') or loc.get_attribute('data-tab') or loc.get_attribute('title') or ''
        except Exception:
            txt = ''
    if not txt:
        try:
            txt = loc.get_attribute('data-view') or loc.get_attribute('data-page') or ''
        except Exception:
            txt = ''
    tag = loc.evaluate('n => n.tagName.toLowerCase()')
    return f'{tag}:{txt[:34]}'


def run():
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
        ctx.on('page', lambda pg: pg.close() if pg != ctx.pages[0] else None)

        def on_dialog(d):
            try:
                d.accept('这是一段补录的课堂转写')
            except Exception:
                pass

        ctx.on('dialog', on_dialog)

        page = ctx.new_page()
        page.set_default_timeout(6000)
        def _chooser(fc):
            try:
                fc.set_files([])
            except Exception:
                pass
        page.on('filechooser', _chooser)

        case = Case(page)

        only = os.environ.get('ONLY', '')
        scopes = [x for x in SCOPES if not only or only in x[0]]
        for name, scope_sel, nav, onboarding, ready_sel in scopes:
            # 引导页需要服务端 onboarded=false
            page.request.post(BASE + '__mock/reset')
            page.request.post(BASE + '__mock/onboarded', data={'on': not onboarding})

            page.goto(BASE, wait_until='domcontentloaded')
            wait_ready(page, onboarding)
            if not onboarding:
                try:
                    nav(page)
                except PWTimeout:
                    pass
                page.wait_for_timeout(400)
            else:
                nav(page)
                page.wait_for_timeout(400)

            try:
                page.wait_for_selector(ready_sel, timeout=5000)
            except PWTimeout:
                results.append({'scope': name, 'index': -1, 'label': '(容器未出现)',
                                'ok': False, 'errors': ['容器 ' + ready_sel + ' 未出现']})
                continue

            total = click_targets(page, scope_sel).count()
            if total == 0:
                results.append({'scope': name, 'index': -1, 'label': '(没有可点元素)', 'ok': True, 'errors': []})
                continue

            for i in range(total):
                page.request.post(BASE + '__mock/reset')
                page.request.post(BASE + '__mock/onboarded', data={'on': not onboarding})
                page.goto(BASE, wait_until='domcontentloaded')
                wait_ready(page, onboarding)
                try:
                    nav(page)
                    page.wait_for_timeout(350)
                    page.wait_for_selector(ready_sel, timeout=4000)
                except PWTimeout:
                    pass

                targets = click_targets(page, scope_sel)
                if i >= targets.count():
                    break
                loc = targets.nth(i)
                try:
                    label = label_of(loc)
                except Exception:
                    label = f'#{i}'

                case.start()
                err = ''
                try:
                    loc.scroll_into_view_if_needed(timeout=2500)
                except Exception:
                    pass
                try:
                    loc.click(timeout=3500)
                    page.wait_for_timeout(450)
                except Exception as e:
                    msg = str(e)
                    if 'intercepts pointer events' in msg or 'not stable' in msg:
                        try:
                            loc.click(timeout=2500, force=True)
                            page.wait_for_timeout(450)
                        except Exception as e2:
                            err = 'click: ' + str(e2).split('\n')[0]
                    elif 'Timeout' in msg:
                        err = 'click timeoout: ' + msg.split('\n')[0]
                    else:
                        err = 'click: ' + msg.split('\n')[0]
                case.stop()

                errs = ([err] if err else []) + case.errors
                results.append({'scope': name, 'index': i, 'label': label,
                                'ok': not errs, 'errors': errs})

            # 每个作用域留一张整页图
            try:
                page.goto(BASE, wait_until='domcontentloaded')
                wait_ready(page, onboarding)
                nav(page)
                page.wait_for_timeout(800)
                page.screenshot(path=os.path.join(SHOT, f'{len(results)}-{name.replace(" ", "_").replace("·", "")}.png'))
            except Exception:
                pass

        browser.close()

    all_rows = []
    if os.environ.get('RESET') != '1' and os.path.exists(OUT):
        try:
            with open(OUT, encoding='utf-8') as f:
                all_rows = json.load(f)
        except Exception:
            all_rows = []
    if os.environ.get('RESET') == '1':
        all_rows = []
    # 同一作用域重跑时替换旧结果
    scope_names = {r['scope'] for r in results}
    all_rows = [r for r in all_rows if r['scope'] not in scope_names] + results
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(all_rows, f, ensure_ascii=False, indent=2)

    bad = [r for r in results if not r['ok']]
    print(f'用例 {len(results)} 个，失败 {len(bad)} 个')
    for r in bad:
        print(f"  ✗ [{r['scope']}] {r['label']}")
        for e in r['errors'][:3]:
            print('      ' + e)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(run())
