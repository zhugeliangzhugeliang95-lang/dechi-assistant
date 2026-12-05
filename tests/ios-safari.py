"""Optional Safari acceptance check on a booted iPhone simulator with WebDriver enabled."""
import base64
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import time
import urllib.error
import urllib.request

out = Path('output/playwright')
out.mkdir(parents=True, exist_ok=True)
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
driver_url = f'http://127.0.0.1:{port}'
driver = subprocess.Popen(['safaridriver', '-p', str(port)])
server = subprocess.Popen(['node', 'server/local.ts'], env={
    **os.environ, 'PORT': '0', 'HOST': '127.0.0.1', 'DATABASE_PATH': ':memory:', 'AI_API_KEY': ''
}, stdout=subprocess.PIPE, text=True)
session = ''
def call(method, path, data=None):
    payload = None if data is None else json.dumps(data).encode()
    req = urllib.request.Request(driver_url + path, method=method, data=payload,
                                 headers={'Content-Type': 'application/json'})
    try:
        with opener.open(req, timeout=50) as response:
            return json.load(response)['value']
    except urllib.error.HTTPError as error:
        raise RuntimeError(error.read().decode()[:800]) from error

def wait(fn, seconds=20):
    deadline = time.monotonic() + seconds
    last = None
    while time.monotonic() < deadline:
        try:
            result = fn()
            if result:
                return result
        except (RuntimeError, OSError) as err:
            last = err
        time.sleep(.2)
    raise RuntimeError(f'Safari wait expired: {last or fn}')

def script(code):
    return call('POST', session + '/execute/sync', {'script': code, 'args': []})

def element(selector):
    result = call('POST', session + '/element', {'using': 'css selector', 'value': selector})
    return result['element-6066-11e4-a52e-4f735466cecf']

def tap(selector):
    wait(lambda: element(selector))
    # The simulator driver's coordinate click can land outside the requested
    # element. Exercise each real page handler with a DOM click on its control.
    return call('POST', session + '/execute/sync', {'script': "document.querySelector(arguments[0]).click()", 'args': [selector]})

def screenshot(name):
    png = base64.b64decode(call('GET', session + '/screenshot'))
    assert png.startswith(b'\x89PNG')
    (out / name).write_bytes(png)

try:
    origin = re.search(r'http://127\.0\.0\.1:\d+', server.stdout.readline()).group()
    wait(lambda: call('GET', '/status'))
    caps = {'browserName': 'Safari', 'platformName': 'iOS', 'safari:useSimulator': True,
            'safari:deviceType': 'iPhone'}
    if os.environ.get('IOS_DEVICE_UDID'):
        caps['safari:deviceUDID'] = os.environ['IOS_DEVICE_UDID']
    result = call('POST', '/session', {'capabilities': {'alwaysMatch': caps}})
    session = '/session/' + result['sessionId']
    print('Safari', result['capabilities'].get('browserVersion'), result['capabilities'].get('platformVersion'), flush=True)
    call('POST', session + '/url', {'url': origin})
    wait(lambda: script("return document.querySelector('.study-figure img')?.naturalWidth > 0 && document.querySelector('.studio-access-bar')"))
    assert script('return document.documentElement.scrollWidth <= innerWidth')
    screenshot('ios16e-home.png')
    tap('.studio-access-bar input')
    wait(lambda: script("return document.querySelector('.studio-access-bar input').checked && !document.querySelector('.studio-access-bar button').disabled"))
    tap('.studio-access-bar button')
    wait(lambda: script("return !document.querySelector('.studio-access-bar') && !!document.querySelector('.bulk-picker input')"))
    tap('.studio-stages button:nth-child(2)')
    wait(lambda: element('.studio-editor input[maxlength="24"]'))
    script("""const field=document.querySelector('.studio-editor input[maxlength="24"]');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'排版练习');
          field.dispatchEvent(new Event('input',{bubbles:true}))""")
    wait(lambda: script("return !document.querySelector('.studio-save button').disabled"))
    tap('.studio-save button')
    wait(lambda: script("return document.body.innerText.includes('已保存到这个浏览器')"))
    call('POST', session + '/refresh', {})
    tap('.studio-stages button:nth-child(2)')
    wait(lambda: script("return document.querySelector('.studio-editor input[maxlength=\"24\"]')?.value === '排版练习'"))
    call('POST', session + '/url', {'url': origin + '/#/analyze/contact'})
    wait(lambda: script("return [...document.querySelectorAll('button')].find(b=>b.textContent.includes('试用虚构素材'))"))
    script("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('试用虚构素材')).click()")
    tap('.studio-editor .check-line input')
    tap('.studio-editor fieldset > button.button')
    wait(lambda: script("return !!document.querySelector('.lead-options button')"))
    tap('.evidence-block .button')
    wait(lambda: script("return !!document.querySelector('.coach-bridge') || location.hash.includes('coach')"))
    wait(lambda: script("return !!document.querySelector('.check-line input')"))
    script("[...document.querySelectorAll('label')].find(l=>l.textContent.includes('我有权使用这些文字')).querySelector('input').click()")
    script("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('生成三条建议')).click()")
    wait(lambda: script("return document.querySelectorAll('.reply-option').length===3"))
    assert script('return !!navigator.serviceWorker.controller')
    assert script('return document.documentElement.scrollWidth <= innerWidth')
    screenshot('ios16e-review.png')
    call('POST', session + '/url', {'url': origin + '/#/learn/brief'})
    wait(lambda: script("return [...document.querySelectorAll('button')].some(b=>b.textContent.includes('保存进度并开始练习'))"))
    script("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('保存进度并开始练习')).click()")
    wait(lambda: script("return document.body.innerText.includes('第 1 / 3 回合')"))
    script("[...document.querySelectorAll('button')].find(b=>b.textContent==='先等回复').click()")
    wait(lambda: script("return document.body.innerText.includes('有人在放风筝')"))
    call('POST', session + '/refresh', {})
    wait(lambda: script("return document.body.innerText.includes('第 2 / 3 回合') && document.body.innerText.includes('有人在放风筝')"))
    print('通过。iPhone 模拟器完成短回复练习第一回合和刷新续练。')
    print('通过。iPhone 模拟器 Safari 实际打开工作室、修改并保存昵称、刷新恢复、分析授权示例、查看三条建议和 Service Worker。')
except Exception:
    if session:
        print('当前页面', script('return document.body.innerText.slice(0,800)'), flush=True)
        screenshot('ios-current-diagnostic.png')
    raise
finally:
    if session:
        try: call('DELETE', session)
        except (OSError, RuntimeError): pass
    driver.terminate()
    server.terminate()
