#!/usr/bin/env python3
"""ClassNote 前端校验用的 mock 后端。

只做两件事：把 web/ 当静态站提供；对 /api/* 返回形状正确、可交互的假数据。
不碰真实录音、截图与模型调用，按钮点下去都能拿到 200。
"""
import json
import mimetypes
import os
import re
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'web'))
ASSETS = os.path.join(os.path.dirname(__file__), 'assets')
NOW = datetime.now(timezone.utc)


def extract_file_part(ctype, raw):
    """从 multipart 里取出文件本体，供背景预览与 <img> 直接使用。"""
    m = re.search(r'boundary=([^;]+)', ctype or '')
    if not m:
        return raw
    boundary = ('--' + m.group(1).strip('"')).encode()
    for part in raw.split(boundary):
        if b'filename=' not in part:
            continue
        body = part.split(b'\r\n\r\n', 1)
        if len(body) == 2:
            return body[1].rstrip(b'\r\n-')
    return raw


def iso(minutes_ago=0):
    return (NOW - timedelta(minutes=minutes_ago)).isoformat().replace('+00:00', 'Z')


CFG = {
    'version': 1,
    'onboarded': True,
    'provider': {
        'mode': 'api', 'preset': 'deepseek', 'baseURL': 'https://api.deepseek.com/v1',
        'apiKey': 'sk-12••••••ab', 'model': 'deepseek-chat', 'protocol': 'openai',
        'temperature': 0.3, 'maxTokens': 4096, 'vision': False, 'timeoutSec': 120,
    },
    'webAI': {
        'site': 'qwen', 'url': 'https://chat.qwen.ai/', 'headless': False, 'loggedIn': True,
        'replyTimeoutSec': 180, 'chatMode': 'per-subject', 'noPrimeOnStart': False,
    },
    'asr': {
        'mode': 'local', 'baseURL': 'https://api.siliconflow.cn/v1',
        'model': 'FunAudioLLM/SenseVoiceSmall', 'apiKey': '', 'language': 'zh',
        'localModel': 'ggml-small-q5_1.bin', 'mirror': '', 'chunkSec': 10,
        'silenceMs': 700, 'threshold': 0.012,
    },
    'ocr': {
        'enabled': True, 'baseUrl': 'http://127.0.0.1:10000/v1', 'model': 'Unlimited-OCR',
        'prompt': 'document parsing.', 'mode': 'fallback', 'timeoutSec': 90, 'maxChars': 6000,
        'forceCpu': False,
    },
    'capture': {
        'mode': 'auto', 'intervalMs': 800, 'autoOnSlide': True, 'hotkey': 'Ctrl+Alt+S',
        'cropBlackBars': True, 'exportHighRes': True, 'maxWidth': 1600,
        'jpegQuality': 82, 'diffThreshold': 8,
    },
    'lesson': {
        'subjects': ['语文', '数学'], 'autoStart': True, 'autoStop': True, 'autoReport': False,
        'analyzeSlides': True, 'notesLanguage': 'zh',
        'manualTimetable': [
            {'weekday': 1, 'start': '08:00', 'end': '08:45', 'subject': '语文', 'room': '高二(3)班'},
            {'weekday': 1, 'start': '10:05', 'end': '10:50', 'subject': '数学', 'room': '高二(3)班'},
        ],
    },
    'integrations': {
        'classIsland': {'enabled': True, 'dataDir': 'C:/ClassIsland/data',
                        'exePath': 'C:/ClassIsland/ClassIsland.exe', 'pollMs': 1000},
        'icc': {'enabled': True, 'exePath': '', 'pluginDir': '', 'autoInject': True},
    },
    'ui': {
        'theme': 'claude', 'accent': '', 'density': 'comfortable', 'sidebarCollapsed': False,
        'fontScale': 100, 'customThemes': [], 'showFloatBall': True, 'style': 'legacy',
        'hideStyleNotice': False,
        'background': {'kind': 'none', 'file': '', 'opacity': 100, 'dim': 35, 'blur': 0, 'fit': 'cover'},
    },
    'server': {'access': 'local', 'token': 'cn_demo8f3a1c5b'},
    'notify': {'enabled': False, 'providers': []},
    'github': {'repo': 'tangyuan9325/ClassNote', 'checkUpdates': True, 'mirror': 'auto', 'mirrors': []},
    'agent': {'permission': 'remind', 'model': '', 'maxSteps': 6},
}

THEMES = [
    {'id': 'claude', 'name': '羊皮纸', 'note': 'ClassNote 默认的暖白纸感', 'swatch': '#c96442'},
    {'id': 'graphite', 'name': '石墨', 'note': '低对比深色，适合暗光教室', 'swatch': '#8b8b86'},
    {'id': 'mist', 'name': '薄雾', 'note': '偏冷的灰蓝，长时间看不刺眼', 'swatch': '#6b8fa8'},
    {'id': 'forest', 'name': '松林', 'note': '深绿底，投影时更沉静', 'swatch': '#7d9b6a'},
]

PRESETS = [
    {'id': 'deepseek', 'name': 'DeepSeek', 'note': '性价比高，中文稳', 'protocol': 'openai',
     'baseURL': 'https://api.deepseek.com/v1', 'models': ['deepseek-chat', 'deepseek-reasoner'], 'vision': False},
    {'id': 'qwen', 'name': '通义千问', 'note': '支持图片理解', 'protocol': 'openai',
     'baseURL': 'https://dashscope.aliyuncs.com/compatible-mode/v1',
     'models': ['qwen-plus', 'qwen-vl-max'], 'vision': True},
    {'id': 'kimi', 'name': 'Kimi', 'note': '长上下文', 'protocol': 'openai',
     'baseURL': 'https://api.moonshot.cn/v1', 'models': ['moonshot-v1-8k'], 'vision': False},
    {'id': 'zhipu', 'name': '智谱 GLM', 'note': '国内直连', 'protocol': 'openai',
     'baseURL': 'https://open.bigmodel.cn/api/paas/v4', 'models': ['glm-4-plus', 'glm-4v'], 'vision': True},
    {'id': 'siliconflow', 'name': 'SiliconFlow', 'note': '聚合多模型', 'protocol': 'openai',
     'baseURL': 'https://api.siliconflow.cn/v1', 'models': ['Qwen/Qwen2.5-72B-Instruct'], 'vision': False},
    {'id': 'openai', 'name': 'OpenAI', 'note': '需要海外网络', 'protocol': 'openai',
     'baseURL': 'https://api.openai.com/v1', 'models': ['gpt-4o-mini', 'gpt-4o'], 'vision': True},
    {'id': 'ollama', 'name': 'Ollama 本地', 'note': '完全离线', 'protocol': 'openai',
     'baseURL': 'http://127.0.0.1:11434/v1', 'models': ['qwen2.5:7b'], 'vision': False},
]

WEBSITES = [
    {'id': 'qwen', 'name': '通义千问', 'url': 'https://chat.qwen.ai/', 'note': '浏览器登录即可'},
    {'id': 'deepseek', 'name': 'DeepSeek 网页版', 'url': 'https://chat.deepseek.com/', 'note': '需登录'},
    {'id': 'custom', 'name': '自定义', 'url': '', 'note': '自己填地址与选择器'},
]

NOTIFY_PRESETS = [
    {'id': 'wecom', 'name': '企业微信', 'hint': '群机器人 Webhook'},
    {'id': 'dingtalk', 'name': '钉钉', 'hint': '加签或关键词'},
    {'id': 'feishu', 'name': '飞书', 'hint': '自定义机器人'},
    {'id': 'telegram', 'name': 'Telegram', 'hint': 'Bot Token + ChatID'},
    {'id': 'serverchan', 'name': 'Server酱', 'hint': '微信推送'},
    {'id': 'bark', 'name': 'Bark', 'hint': 'iOS 推送'},
    {'id': 'pushplus', 'name': 'PushPlus', 'hint': '微信服务号'},
    {'id': 'ntfy', 'name': 'ntfy', 'hint': '自建或公共主题'},
    {'id': 'webhook', 'name': '自定义 Webhook', 'hint': 'POST JSON'},
]

SEGMENTS = [
    {
        'id': 'seg-1', 'index': 1, 'slideIndex': 1, 'createdAt': iso(46), 'imageFile': 'p1.png',
        'width': 1600, 'height': 900, 'transcript': '这节课我们看朱自清《荷塘月色》的开头。作者从"这几天心里颇不宁静"写起，交代夜游的缘由。',
        'notes': '## 开篇的作用\n\n- **交代心境**：「颇不宁静」定下全文基调\n- **以动写静**：出门、小路、月色依次铺开\n- 语言上多用叠词与通感，读起来有音乐性',
        'summary': '从「心里颇不宁静」入手，交代夜游缘起。',
        'boardText': '荷塘月色 · 朱自清\n这几天心里颇不宁静。', 'boardSource': 'pptx',
        'keyPoints': ['心境定调', '夜游缘由', '叠词与通感'], 'tips': ['可与《背影》的开头对比'],
        'copyScore': 28, 'copyEvidence': '引用原文 2 处，其余为讲解', 'status': 'done',
        'model': 'deepseek-chat', 'tokens': 812, 'durationSec': 540,
    },
    {
        'id': 'seg-2', 'index': 2, 'slideIndex': 2, 'createdAt': iso(37), 'imageFile': 'p2.png',
        'width': 1600, 'height': 900, 'transcript': '第四段是全文最密的一段，写荷叶、荷花、清香，注意"泻""浮""洗"这几个动词。',
        'notes': '## 荷塘的层次\n\n1. 荷叶：**田田**、**亭亭**\n2. 荷花：**袅娜**、**羞涩**\n3. 清香：若有若无，像远处高楼上渺茫的歌声\n\n> 通感：把嗅觉写成听觉，是这一段的关键。',
        'summary': '按荷叶、荷花、清香三层写荷塘，动词与通感最见功力。',
        'boardText': '', 'boardSource': 'ocr', 'ocrMs': 1840,
        'keyPoints': ['三层写景', '通感手法', '动词锤炼'], 'tips': ['让学生圈出所有叠词'],
        'copyScore': 46, 'copyEvidence': '整段读课件，补充 1 处', 'status': 'done',
        'model': 'deepseek-chat', 'tokens': 964, 'durationSec': 610,
    },
    {
        'id': 'seg-3', 'index': 3, 'slideIndex': 3, 'createdAt': iso(21), 'imageFile': 'p3.png',
        'width': 1600, 'height': 900, 'transcript': '最后回到"热闹是他们的，我什么也没有"，情绪落回去，这是一种闭环。',
        'notes': '', 'summary': '结尾情绪回落，与开篇形成闭环。',
        'boardText': '', 'keyPoints': [], 'tips': [], 'copyScore': -1, 'status': 'analyzing',
        'durationSec': 240,
    },
]

SESSION = {
    'id': 's-demo', 'title': '语文 · 荷塘月色', 'subject': '语文', 'room': '高二(3)班',
    'source': 'classisland', 'startedAt': iso(52), 'endedAt': iso(8), 'status': 'ended',
    'segments': SEGMENTS,
    'messages': [
        {'id': 'm1', 'role': 'user', 'content': '这节课的重点是什么？', 'createdAt': iso(30)},
        {'id': 'm2', 'role': 'assistant', 'content': '三条主线：\n\n1. **情感线索**：不宁静 → 求静 → 复归不宁静\n2. **写景层次**：荷叶、荷花、清香\n3. **语言手法**：通感、叠词、动词锤炼', 'createdAt': iso(29)},
        {'id': 'm3', 'role': 'user', 'content': '通感那段再展开讲讲', 'createdAt': iso(20)},
        {'id': 'm4', 'role': 'assistant', 'content': '「清香」本是嗅觉，作者写成「远处高楼上渺茫的歌声」，把嗅觉转成听觉，距离感和若有若无就出来了。', 'createdAt': iso(19)},
    ],
    'report': {
        'createdAt': iso(6), 'htmlPath': 'report.html', 'pdfPath': 'report.pdf',
        'copyRate': 35, 'summary': '本课围绕《荷塘月色》前四段展开，重点讲写景层次与通感手法，学生互动集中在叠词品味。',
        'title': '语文 · 荷塘月色 · 课堂报告',
    },
    'stats': {'slides': 3, 'words': 1260}, 'aiModel': 'deepseek-chat',
}

SESSIONS = [
    {'id': 's-demo', 'title': '语文 · 荷塘月色', 'subject': '语文', 'startedAt': iso(52),
     'status': 'ended', 'slides': 3, 'words': 1260, 'hasReport': True},
    {'id': 's-2', 'title': '数学 · 圆锥曲线', 'subject': '数学', 'startedAt': iso(60 * 26),
     'status': 'ended', 'slides': 5, 'words': 2180, 'hasReport': True},
    {'id': 's-3', 'title': '英语 · Unit 4 Reading', 'subject': '英语', 'startedAt': iso(60 * 50),
     'status': 'ended', 'slides': 4, 'words': 980, 'hasReport': False},
    {'id': 's-4', 'title': '物理 · 电磁感应', 'subject': '物理', 'startedAt': iso(60 * 74),
     'status': 'ended', 'slides': 6, 'words': 3020, 'hasReport': True},
    {'id': 's-5', 'title': '化学 · 化学平衡', 'subject': '化学', 'startedAt': iso(60 * 98),
     'status': 'ended', 'slides': 4, 'words': 1440, 'hasReport': False},
]

STATE = {'running': True, 'theme': 'claude', 'style': 'legacy', 'mirror': 'auto'}
BG = {'bytes': None, 'kind': 'none', 'file': ''}


PLUGIN_SKILLS = [
    {'id': 'lesson-focus', 'name': '课堂聚焦', 'kind': 'skill', 'version': '1.1.0',
     'description': '把当页板书压成三条要点，适合放在课末回顾。',
     'capabilities': ['读片段', '改笔记'], 'permissions': ['写笔记'], 'tools': ['session.read', 'note.write'],
     'enabled': True, 'builtIn': True, 'prompt': '你是一位善于提炼板书结构的助教……'},
    {'id': 'quiz-maker', 'name': '随堂小测', 'kind': 'skill', 'version': '1.0.2',
     'description': '根据本课内容生成 3 道选择题，并给出答案与解析。',
     'capabilities': ['读片段'], 'permissions': [], 'tools': ['session.read'],
     'enabled': False, 'prompt': '请根据课堂记录出 3 道选择题……'},
]

MARKET_ITEMS = [
    {'id': 'mindmap', 'name': '思维导图', 'kind': 'skill', 'version': '1.2.0',
     'description': '按页生成可折叠的思维导图，导出 Markdown。', 'capabilities': ['读片段'], 'permissions': ['写文件'],
     'downloads': 12800, 'stars': 320},
    {'id': 'lab-note', 'name': '实验记录', 'kind': 'skill', 'version': '0.9.4',
     'description': '把实验课的步骤、现象与结论整理成表格。', 'capabilities': ['读片段'], 'permissions': [],
     'downloads': 4300, 'stars': 86},
    {'id': '@dsh/terminal', 'name': 'DSH 终端', 'kind': 'external', 'package': '@deepseek/dsh-terminal',
     'description': '在 DSH 里跑命令并回传结果。', 'url': 'https://github.com/deepseek-ai/deepseek-harness',
     'module': 'automation', 'downloads': 22000, 'stars': 1200},
]

MARKET_DSH = [
    {'id': '@dsh/terminal', 'name': 'DSH 终端', 'kind': 'external', 'package': '@deepseek/dsh-terminal',
     'description': '在 DSH 里跑命令并回传结果。', 'url': 'https://github.com/deepseek-ai/deepseek-harness',
     'module': 'automation', 'downloads': 22000, 'stars': 1200},
    {'id': '@dsh/browser', 'name': '浏览器工具', 'kind': 'external', 'package': '@deepseek/dsh-browser',
     'description': '让 Agent 打开网页、读取正文。', 'url': 'https://github.com/deepseek-ai/deepseek-harness',
     'module': 'web', 'downloads': 9800, 'stars': 640},
]

AGENT_TOOLS = [
    {'name': 'session.read', 'title': '读课堂记录', 'readOnly': True, 'description': '读取本课片段、转写与笔记。'},
    {'name': 'note.write', 'title': '写笔记', 'readOnly': False, 'description': '修改某一页的笔记内容，需要确认。'},
    {'name': 'report.build', 'title': '生成报告', 'readOnly': False, 'description': '汇总本课内容并导出 PDF。'},
]

AGENT_MODELS = [
    {'id': '', 'name': '跟随全局设置', 'ready': True},
    {'id': 'deepseek-chat', 'name': 'DeepSeek Chat', 'ready': True},
    {'id': 'web:qwen', 'name': '网页版 · 通义千问', 'ready': True},
    {'id': 'qwen-vl-max', 'name': '通义千问 VL', 'ready': False},
]

ASR_MODELS = [
    {'id': 'ggml-tiny-q5_1.bin', 'name': 'tiny', 'tag': '32 MB', 'size': 33554432, 'quality': 2, 'speed': 5,
     'note': '最快，适合老旧机器。', 'installed': False, 'partial': 0, 'active': False},
    {'id': 'ggml-base-q5_1.bin', 'name': 'base', 'tag': '57 MB', 'size': 59768832, 'quality': 3, 'speed': 4,
     'note': '轻量，安静教室够用。', 'installed': True, 'partial': 0, 'active': False},
    {'id': 'ggml-small-q5_1.bin', 'name': 'small', 'tag': '182 MB', 'size': 190840832, 'quality': 4, 'speed': 3,
     'note': '均衡，默认选择。', 'installed': True, 'partial': 0, 'active': True},
    {'id': 'ggml-medium-q5_1.bin', 'name': 'medium', 'tag': '514 MB', 'size': 539000000, 'quality': 5, 'speed': 2,
     'note': '更准，但需要更好的 CPU。', 'installed': False, 'partial': 12582912, 'active': False},
]

DSH = {
    'phase': 'stopped', 'installed': True, 'busy': False, 'nodeOk': True, 'nodeVersion': 'v22.13.1',
    'minNode': '20.0.0', 'dshVersion': '0.4.2', 'running': False, 'port': 4801,
    'plugins': ['@deepseek/dsh-terminal'], 'url': '',
}

UPDATE = {
    'task': {'state': 'idle'},
    'last': {'at': '2026-10-30T21:12:00Z', 'ok': True, 'from': '1.2.12', 'to': '1.2.13', 'files': 12,
             'log': 'C:/ClassNote/logs/update.log'},
    'hasLast': True, 'running': False, 'mirror': 'auto', 'speedTestOff': False, 'lastNode': '',
}

NODES = [
    {'id': 'ghfast', 'name': 'ghfast.top', 'note': '国内常见加速', 'tested': True, 'ok': True,
     'speed': 3.2 * (1 << 20), 'latency': 180, 'size': 80716179},
    {'id': 'ghproxy', 'name': 'ghproxy.net', 'note': '备用线路', 'tested': True, 'ok': True,
     'speed': 1.1 * (1 << 20), 'latency': 320, 'size': 80716179},
    {'id': 'direct', 'name': 'GitHub 直连', 'note': '不走代理', 'tested': True, 'ok': False,
     'error': '超时', 'size': 80716179},
]


_CFG0 = json.loads(json.dumps(CFG))
_SKILLS0 = json.loads(json.dumps(PLUGIN_SKILLS))
_MSGS0 = json.loads(json.dumps(SESSION['messages']))
_ASR0 = json.loads(json.dumps(ASR_MODELS))
_DSH0 = json.loads(json.dumps(DSH))


def reset_mock():
    CFG.clear()
    CFG.update(json.loads(json.dumps(_CFG0)))
    PLUGIN_SKILLS[:] = json.loads(json.dumps(_SKILLS0))
    SESSION['messages'] = json.loads(json.dumps(_MSGS0))
    ASR_MODELS[:] = json.loads(json.dumps(_ASR0))
    DSH.clear()
    DSH.update(json.loads(json.dumps(_DSH0)))
    UPDATE['task'] = {'state': 'idle'}
    STATE['running'] = True


def j(obj):
    return json.dumps(obj, ensure_ascii=False).encode()


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def send(self, code=200, body=b'', ctype='application/json; charset=utf-8'):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        if body:
            self.wfile.write(body)

    def ok(self, obj=None):
        self.send(200, j(obj if obj is not None else {'ok': True}))

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if not n:
            return {}
        try:
            return json.loads(self.rfile.read(n) or b'{}')
        except Exception:
            return {}

    def do_DELETE(self):
        p = urlparse(self.path).path
        if p in ('/api/ui/background/clear', '/api/ui/background'):
            CFG['ui']['background'] = {'kind': 'none', 'file': '', 'opacity': 100, 'dim': 35, 'blur': 0, 'fit': 'cover'}
            BG['bytes'] = None
            BG['kind'] = 'none'
            self.ok({'ok': True, 'config': {'config': CFG}})
            return
        self.send(404, j({'error': 'not found'}))

    # ---------- GET ----------
    def do_GET(self):
        u = urlparse(self.path)
        p, q = u.path, parse_qs(u.query)

        if p == '/api/events':
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('Connection', 'keep-alive')
            self.end_headers()
            try:
                for _ in range(30):
                    self.wfile.write(b': keep-alive\n\n')
                    self.wfile.flush()
                    time.sleep(10)
            except Exception:
                return
            return

        if p == '/api/ui/background/file':
            data = BG['bytes'] or open(os.path.join(ASSETS, 'p1.png'), 'rb').read()
            ctype = 'video/mp4' if BG['kind'] == 'video' else 'image/png'
            self.send_response(200)
            self.send_header('Content-Type', ctype)
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if p == '/api/bootstrap':
            self.ok({
                'app': {'version': '1.2.14', 'build': 'dev', 'platform': 'windows/amd64',
                        'paths': {'root': 'C:/ClassNote', 'sessions': 'C:/ClassNote/data/sessions',
                                  'reports': 'C:/ClassNote/data/reports'},
                        'port': 8899, 'url': 'http://127.0.0.1:8899/', 'pid': 4321,
                        'onboarded': CFG['onboarded']},
                'config': {'config': CFG, 'path': 'C:/ClassNote/data/config.json'},
                'presets': PRESETS, 'webSites': WEBSITES, 'themes': THEMES,
                'notifyPresets': NOTIFY_PRESETS,
                'status': self.status_payload(), 'now': iso(),
                'server': {'access': CFG['server']['access'], 'token': CFG['server']['token'],
                           'urls': ['http://127.0.0.1:8899/', 'http://192.168.1.23:8899/?token=' + CFG['server']['token']]},
            })
            return

        if p == '/api/status':
            self.ok(self.status_payload())
            return

        if p == '/api/session':
            sid = (q.get('id') or [''])[0]
            if sid and sid != 's-demo':
                sess = dict(SESSION)
                sess['id'] = sid
                sess['title'] = next((x['title'] for x in SESSIONS if x['id'] == sid), '课堂记录')
                sess['messages'] = []
                sess['report'] = None
                self.ok({'session': sess, 'live': False})
            else:
                self.ok({'session': SESSION, 'live': True})
            return

        if p == '/api/sessions':
            self.ok({'sessions': SESSIONS})
            return

        if p == '/api/agent/info':
            self.ok({'models': AGENT_MODELS, 'tools': AGENT_TOOLS, 'toolNames': [t['name'] for t in AGENT_TOOLS],
                     'grants': [], 'currentModel': CFG['agent']['model']})
            return

        if p == '/api/plugins':
            self.ok({'skills': PLUGIN_SKILLS, 'broken': []})
            return

        if p == '/api/plugins/market':
            ch = (q.get('channel') or ['classnote'])[0]
            kw = (q.get('q') or [''])[0].strip().lower()
            cat = (q.get('category') or [''])[0]
            items = list(MARKET_DSH if ch == 'dsh' else MARKET_ITEMS)
            if kw:
                items = [x for x in items if kw in (x['name'] + x.get('description', '')).lower()]
            if cat:
                items = [x for x in items if x.get('module') == cat]
            self.ok({'ok': True, 'items': items, 'total': len(items), 'source': 'mock-catalog', 'stale': False,
                     'channels': [{'id': 'classnote', 'name': 'ClassNote', 'count': 18},
                                  {'id': 'dsh', 'name': 'DeepSeek Harness', 'count': 4213}],
                     'categoryList': [{'id': 'automation', 'name': '自动化', 'count': 96},
                                      {'id': 'web', 'name': '网页', 'count': 74}]})
            return

        if p == '/api/plugins/slots':
            self.ok({'slots': [{'slot': 'statusbar', 'title': '专注模式', 'pluginId': 'lesson-focus', 'body': '本页要点已提炼'},
                               {'slot': 'dashboard', 'title': '今日目标', 'pluginId': 'lesson-focus',
                                'body': '完成 2 节课的笔记整理', 'href': 'https://example.com'}]})
            return

        if p == '/api/themes/market':
            self.ok({'themes': [{'id': 'ink', 'name': '墨', 'author': '林老师', 'note': '黑白高对比',
                                 'vars': {'bg': '#f7f7f5', 'accent': '#1f1f1e', 'line': '#d8d8d4'}},
                                {'id': 'ocean', 'name': '海', 'author': '陈老师', 'note': '蓝灰配色',
                                 'vars': {'bg': '#eef3f7', 'accent': '#3d6b8a', 'line': '#c9d8e4'}}]})
            return

        if p == '/api/dsh/status':
            self.ok(DSH)
            return

        if p == '/api/asr/models':
            self.ok({'models': ASR_MODELS, 'task': {'state': 'idle'}, 'ready': False, 'active': 'ggml-small-q5_1.bin',
                     'dir': 'C:/ClassNote/data/asr', 'port': 18095, 'default': 'ggml-small-q5_1.bin',
                     'mirror': CFG['asr']['mirror']})
            return

        if p == '/api/update/status':
            self.ok(dict(UPDATE, mirror=CFG['github']['mirror']))
            return

        if p == '/api/update/check':
            self.ok({'info': {'hasUpdate': True, 'latest': '1.2.15', 'current': '1.2.14',
                              'source': 'GitHub Releases', 'publishedAt': '2026-11-02',
                              'url': 'https://github.com/tangyuan9325/ClassNote/releases',
                              'notes': '· 交互层改用 React\n· 识图面板支持键盘操作\n· 修复若干小问题',
                              'assets': [{'name': 'ClassNote-1.2.15-windows-amd64.zip', 'size': 80716179,
                                          'url': 'https://example.com/a.zip'}]},
                     'nodes': NODES, 'cached': False, 'running': False})
            return

        if p == '/api/env':
            self.ok({'items': [
                {'id': 'powerpoint', 'name': 'PowerPoint', 'ok': True, 'detail': 'Office 2021', 'hint': ''},
                {'id': 'wps', 'name': 'WPS Office', 'ok': False, 'optional': True, 'detail': '未安装',
                 'hint': '没有也能用窗口截图'},
                {'id': 'asr', 'name': '语音模型 whisper', 'ok': True, 'detail': 'small 已就绪', 'hint': ''},
                {'id': 'classisland', 'name': 'ClassIsland', 'ok': True, 'detail': '已连接', 'hint': ''},
            ]})
            return

        if p == '/api/integrations/status':
            self.ok({'classIsland': {'detected': True, 'inClass': False, 'profile': '高二(3)班',
                                     'current': {}, 'source': 'profile'},
                     'icc': {'running': True, 'windowTitle': 'InkCanvasForClass', 'pluginInstalled': True,
                             'pluginVersion': '1.2.0', 'installDir': 'C:/ICC'}})
            return

        if p == '/api/integrations/classisland/plugin':
            self.ok({'installed': True, 'version': '1.2.0', 'pluginsDir': 'C:/ClassIsland/Plugins',
                     'running': True, 'port': 45871, 'state': {'inClass': False, 'subject': ''}})
            return

        if p == '/api/ci/subjects':
            self.ok({'subjects': ['语文', '数学', '英语', '物理', '化学', '生物', '政治', '历史', '地理'],
                     'source': 'classisland'})
            return

        if p == '/api/webai/chats':
            self.ok({'ok': True, 'chats': [{'subject': '语文', 'url': 'https://chat.qwen.ai/c/abc123def',
                                            'primed': True, 'sessions': 3, 'source': 'prewarm'}],
                     'subjects': ['语文', '数学'], 'busy': False})
            return

        if p == '/api/dialog/file':
            self.ok({'path': 'C:/ClassIsland/ClassIsland.exe'})
            return

        if p.startswith('/api/media/'):
            name = p.rsplit('/', 1)[-1].split('?')[0]
            path = os.path.join(ASSETS, name)
            if not os.path.exists(path):
                path = os.path.join(ASSETS, 'p1.png')
            if os.path.exists(path):
                with open(path, 'rb') as f:
                    self.send(200, f.read(), 'image/png')
            else:
                self.send(404, b'no image', 'text/plain')
            return

        if p.startswith('/api/report-file/'):
            self.send(200, '<html><body style="font-family:sans-serif;padding:40px">课堂报告（mock）</body></html>'.encode(),
                      'text/html; charset=utf-8')
            return

        self.serve_static(p)

    def status_payload(self):
        running = STATE['running']
        return {
            'status': {'running': running, 'recording': running, 'speaking': running, 'level': 0.02 if running else 0,
                       'segments': 3, 'words': 1260, 'elapsedSec': 3120, 'sessionId': 's-demo',
                       'title': '语文 · 荷塘月色', 'subject': '语文',
                       'slide': {'presenting': True, 'app': 'PowerPoint', 'index': 3}},
            'classIsland': {'running': True, 'inClass': True, 'subject': '语文', 'preparing': False,
                            'next': '数学', 'nextStart': '10:05', 'profile': '高二(3)班', 'source': 'profile',
                            'today': [{'start': '08:00', 'end': '08:45', 'subject': '语文', 'room': '高二(3)班'},
                                      {'start': '10:05', 'end': '10:50', 'subject': '数学', 'room': '高二(3)班'},
                                      {'start': '14:00', 'end': '14:45', 'subject': '英语', 'room': '高二(3)班'}]},
        }

    # ---------- POST ----------
    def do_POST(self):
        u = urlparse(self.path)
        p = u.path

        # 背景上传是 multipart，不能先按 JSON 读掉 body。
        if p == '/api/ui/background':
            n = int(self.headers.get('Content-Length') or 0)
            raw = self.rfile.read(n) if n else b''
            head = raw[:4096].lower()
            kind = 'video' if (b'content-type: video/' in head or b'.mp4' in head or b'.webm' in head) else 'image'
            BG['bytes'] = extract_file_part(self.headers.get('Content-Type', ''), raw)
            BG['kind'] = kind
            BG['file'] = 'mock-bg.' + ('mp4' if kind == 'video' else 'png')
            CFG['ui']['background'] = {'kind': kind, 'file': BG['file'],
                                       'opacity': 100, 'dim': 35, 'blur': 0, 'fit': 'cover'}
            self.ok({'ok': True, 'config': {'config': CFG}, 'kind': kind, 'file': BG['file']})
            return

        b = self.body()

        if p == '/api/config/reveal':
            self.ok({'ok': True, 'path': 'C:/ClassNote/config.json'})
            return

        if p == '/api/config':
            for k, v in b.items():
                if k in CFG:
                    CFG[k] = v
            self.ok({'config': {'config': CFG}, 'hotkeyError': ''})
            return

        if p == '/api/lesson/start':
            STATE['running'] = True
            self.ok({'session': SESSION})
            return
        if p == '/api/lesson/stop':
            STATE['running'] = False
            self.ok({'session': SESSION})
            return
        if p == '/api/lesson/capture':
            self.ok({'ok': True})
            return
        if p == '/api/lesson/report':
            self.ok({'session': SESSION})
            return
        if p == '/api/lesson/ask':
            SESSION['messages'] += [
                {'id': 'm%d' % (len(SESSION['messages']) + 1), 'role': 'user', 'content': b.get('question', ''),
                 'createdAt': iso()},
                {'id': 'm%d' % (len(SESSION['messages']) + 2), 'role': 'assistant',
                 'content': '这是 mock 的回答：**重点**在写景层次与通感。', 'createdAt': iso()},
            ]
            self.ok({'answer': '这是 mock 的回答：**重点**在写景层次与通感。'})
            return
        if p == '/api/lesson/utterance':
            self.ok({'ok': True})
            return
        if p == '/api/lesson/shot':
            self.ok({'shot': {
                'title': '荷塘月色 · 第四段', 'image': 'p2.png', 'width': 1600, 'height': 900,
                'ocrText': '曲曲折折的荷塘上面，弥望的是田田的叶子。叶子出水很高，像亭亭的舞女的裙。',
                'ocrMs': 1520, 'elapsedMs': 4300, 'model': 'deepseek-chat', 'tokens': 380,
                'warning': '', 'explain': '这段从**荷叶**写到**荷花**，再到**清香**，视线由近及远。',
                'points': ['叠词：田田、亭亭、袅娜', '通感：清香 → 歌声', '动词：泻、浮、洗'],
                'ask': ['把「泻」换成「照」会差在哪？', '这一段和结尾的「热闹」怎么呼应？'],
            }})
            return
        if p == '/api/ocr/test':
            dev = 'cpu' if CFG['ocr'].get('forceCpu') else 'gpu'
            self.ok({'ok': True, 'chars': 128, 'elapsedMs': 2400 if dev == 'gpu' else 9800,
                     'desc': f'Unlimited-OCR · {dev.upper()}', 'device': dev,
                     'text': '曲曲折折的荷塘上面，弥望的是田田的叶子……'})
            return

        if p == '/api/agent/permission':
            if 'permission' in b:
                CFG['agent']['permission'] = b['permission']
            if 'model' in b:
                CFG['agent']['model'] = b['model']
            if 'maxSteps' in b:
                CFG['agent']['maxSteps'] = b['maxSteps']
            self.ok({'ok': True})
            return
        if p == '/api/agent/approve':
            self.ok({'ok': True})
            return
        if p == '/api/agent/run':
            self.ok({'answer': '这节课的重点有三条：情感线索、写景层次、语言手法。', 'stop': 'final'})
            return

        if p == '/api/plugins/install':
            self.ok({'ok': True})
            return
        if p == '/api/plugins/toggle':
            for sk in PLUGIN_SKILLS:
                if sk['id'] == b.get('id'):
                    sk['enabled'] = bool(b.get('enabled'))
            self.ok({'ok': True})
            return
        if p == '/api/plugins/delete':
            PLUGIN_SKILLS[:] = [x for x in PLUGIN_SKILLS if x['id'] != b.get('id')]
            self.ok({'ok': True})
            return
        if p == '/api/plugins/save':
            for sk in PLUGIN_SKILLS:
                if sk['id'] == b.get('id'):
                    sk['prompt'] = b.get('prompt', sk.get('prompt', ''))
            self.ok({'ok': True})
            return

        if p == '/api/themes/import':
            t = b.get('theme') or b
            if t.get('id'):
                CFG['ui']['customThemes'] = [x for x in CFG['ui']['customThemes'] if x['id'] != t['id']] + [t]
            self.ok({'custom': CFG['ui']['customThemes'], 'theme': t})
            return
        if p == '/api/themes/delete':
            CFG['ui']['customThemes'] = [x for x in CFG['ui']['customThemes'] if x['id'] != b.get('id')]
            self.ok({'custom': CFG['ui']['customThemes']})
            return
        if p == '/api/themes/save':
            t = {'id': b.get('id'), 'name': b.get('name'), 'vars': b.get('vars') or {}}
            CFG['ui']['customThemes'] = [x for x in CFG['ui']['customThemes'] if x['id'] != t['id']] + [t]
            self.ok({'custom': CFG['ui']['customThemes'], 'theme': t})
            return

        if p == '/api/dsh/status':
            self.ok(DSH)
            return
        if p == '/api/dsh/install':
            DSH.update(phase='installing', busy=True)
            threading.Timer(2.0, lambda: DSH.update(phase='stopped', busy=False, installed=True)).start()
            self.ok({'ok': True})
            return
        if p == '/api/dsh/start':
            DSH.update(phase='running', running=True, url='http://127.0.0.1:4801/')
            self.ok({'ok': True, 'url': 'http://127.0.0.1:4801/'})
            return
        if p == '/api/dsh/stop':
            DSH.update(phase='stopped', running=False, url='')
            self.ok({'ok': True})
            return
        if p == '/api/dsh/plugin':
            DSH['plugins'] = list(set(DSH['plugins'] + [b.get('package', '')]))
            self.ok({'ok': True})
            return

        if p == '/api/asr/models/download':
            self.ok({'ok': True})
            return
        if p == '/api/asr/models/cancel':
            self.ok({'ok': True})
            return
        if p == '/api/asr/models/activate':
            for m in ASR_MODELS:
                m['active'] = m['id'] == b.get('id')
            self.ok({'ok': True})
            return
        if p == '/api/asr/models/delete':
            for m in ASR_MODELS:
                if m['id'] == b.get('id'):
                    m['installed'] = False
                    m['partial'] = 0
                    m['active'] = False
            self.ok({'ok': True})
            return
        if p == '/api/asr/mic':
            self.ok({'ok': True, 'message': '麦克风正常，峰值 -18 dB', 'devices': 2})
            return

        if p == '/api/update/nodes':
            self.ok({'nodes': NODES, 'cached': False})
            return
        if p == '/api/update/download':
            UPDATE['task'] = {'state': 'downloading', 'done': 12000000, 'total': 80716179, 'speed': 2.4 * (1 << 20),
                              'node': 'ghfast.top'}
            self.ok({'task': UPDATE['task'], 'first': 'ghfast.top'})
            return
        if p == '/api/update/cancel':
            UPDATE['task'] = {'state': 'canceled'}
            self.ok({'ok': True})
            return
        if p == '/api/update/apply':
            self.ok({'ok': True})
            return

        if p == '/api/integrations/classisland/install':
            self.ok({'plugin': {'installed': True}})
            return
        if p == '/api/integrations/classisland/uninstall':
            self.ok({'ok': True})
            return
        if p == '/api/integrations/classisland/notify':
            self.ok({'ok': True})
            return
        if p == '/api/integrations/icc/inject':
            self.ok({'ok': True, 'message': '已注入 ICC 桥接插件'})
            return
        if p == '/api/integrations/icc/eject':
            self.ok({'ok': True})
            return

        if p == '/api/provider/test':
            self.ok({'ok': True, 'latencyMs': 620, 'model': 'deepseek-chat', 'reply': '你好，我是课堂助手。'})
            return
        if p == '/api/webai/login':
            self.ok({'ok': True, 'message': '已打开浏览器，请完成登录'})
            return
        if p == '/api/webai/check':
            self.ok({'ok': True, 'message': '登录状态可用'})
            return
        if p == '/api/webai/prime':
            self.ok({'subjects': ['语文', '数学']})
            return
        if p == '/api/webai/chats/set':
            self.ok({'ok': True})
            return

        if p == '/api/notify/test':
            self.ok({'results': {'企业微信': '已发送', 'Bark': '已发送'}})
            return

        if p == '/api/open':
            self.ok({'ok': True})
            return
        if p == '/api/shutdown':
            self.ok({'ok': True})
            return
        if p == '/api/config/reset':
            self.ok({'ok': True})
            return

        if p.startswith('/__mock/'):
            if p == '/__mock/running':
                STATE['running'] = b.get('on', True)
                self.ok(STATE)
                return
            if p == '/__mock/onboarded':
                CFG['onboarded'] = bool(b.get('on', True))
                self.ok(CFG)
                return
            if p == '/__mock/reset':
                reset_mock()
                self.ok({'ok': True})
                return

        self.ok({'ok': True})

    # ---------- 静态 ----------
    def serve_static(self, p):
        rel = p.lstrip('/') or 'index.html'
        if rel.endswith('/'):
            rel += 'index.html'
        path = os.path.normpath(os.path.join(ROOT, rel))
        if not path.startswith(ROOT) or not os.path.isfile(path):
            path = os.path.join(ROOT, 'index.html')
        with open(path, 'rb') as f:
            data = f.read()
        ctype = mimetypes.guess_type(path)[0] or 'application/octet-stream'
        if ctype.startswith('text/') or ctype in ('application/javascript', 'application/json'):
            ctype += '; charset=utf-8'
        self.send(200, data, ctype)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8899))
    srv = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    print(f'mock on http://127.0.0.1:{port}')
    srv.serve_forever()
