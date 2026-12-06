#!/usr/bin/env python3
"""为交付生成效果图。"""
import os
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8899/'
OUT = '/workspace'


def reset(pg):
    pg.request.post(BASE + '__mock/reset')
    pg.request.post(BASE + '__mock/onboarded', data={'on': True})
    pg.goto(BASE, wait_until='domcontentloaded')
    pg.wait_for_selector('#app')
    pg.wait_for_timeout(1400)


def shot(pg, name):
    pg.screenshot(path=os.path.join(OUT, name))
    print('saved', name)


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
    ctx.on('dialog', lambda d: d.accept('这是一段补录的课堂转写'))
    pg = ctx.new_page()
    pg.set_default_timeout(8000)

    reset(pg)
    shot(pg, 'React-01-课堂实录.png')

    # 夜间主题
    pg.click('#btn-settings')
    pg.wait_for_timeout(600)
    pg.click('#drawer-tabs button[data-tab="appearance"]')
    pg.wait_for_timeout(500)
    pg.locator('[data-theme="graphite"]').click()
    pg.wait_for_timeout(700)
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(600)
    shot(pg, 'React-02-夜间.png')

    reset(pg)
    pg.click('#view-switch button[data-view="history"]')
    pg.wait_for_timeout(600)
    shot(pg, 'React-03-历史.png')

    reset(pg)
    pg.click('.rail-item[data-page="agent"]')
    pg.wait_for_timeout(700)
    pg.click('#agent-suggest button')
    pg.wait_for_timeout(1400)
    shot(pg, 'React-04-Agent.png')

    reset(pg)
    pg.click('.rail-item[data-page="plugins"]')
    pg.wait_for_timeout(1600)
    shot(pg, 'React-05-插件商城.png')

    reset(pg)
    pg.click('.rail-item[data-page="themes"]')
    pg.wait_for_timeout(1200)
    shot(pg, 'React-06-主题商店.png')

    reset(pg)
    pg.click('#btn-settings')
    pg.wait_for_timeout(600)
    pg.click('#drawer-tabs button[data-tab="capture"]')
    pg.wait_for_timeout(500)
    shot(pg, 'React-07-设置.png')

    reset(pg)
    pg.click('#btn-shot')
    pg.wait_for_timeout(1600)
    shot(pg, 'React-08-识图.png')

    # 手机端
    m = ctx.new_page()
    m.set_viewport_size({'width': 390, 'height': 844})
    m.request.post(BASE + '__mock/reset')
    m.goto(BASE, wait_until='domcontentloaded')
    m.wait_for_selector('#app')
    m.wait_for_timeout(1500)
    m.screenshot(path=os.path.join(OUT, 'React-09-手机端.png'))
    print('saved React-09-手机端.png')
    m.close()

    # 设置 · 外观（背景与主题）
    reset(pg)
    pg.click('#btn-settings')
    pg.wait_for_timeout(700)
    pg.click('#drawer-tabs button[data-tab="appearance"]')
    pg.wait_for_timeout(600)
    shot(pg, 'React-11-设置-外观.png')
    pg.keyboard.press('Escape')
    pg.wait_for_timeout(400)

    # 引导
    pg.request.post(BASE + '__mock/onboarded', data={'on': False})
    pg.goto(BASE, wait_until='domcontentloaded')
    pg.wait_for_selector('#onboarding')
    pg.wait_for_timeout(600)
    pg.click('#ob-next-1')
    pg.wait_for_timeout(500)
    shot(pg, 'React-10-引导.png')

    b.close()
