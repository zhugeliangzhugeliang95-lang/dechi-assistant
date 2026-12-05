"""Verify the self-hosted OCR release. Use --restore to fetch the pinned upstream bytes."""

import argparse
import base64
import concurrent.futures
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import tarfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1] / 'public' / 'ocr'
MODELS = '87416418657359cb625c412a48b6e1d6d41c29bd'
JS = '9d9b666ad5d253451857f4085763e2a9586e984f'
MODEL_NAMES = ('chi_sim', 'eng')
BROWSER_MODULES = ('base64-js', 'bmp-js', 'buffer', 'idb-keyval', 'ieee754', 'is-url',
                   'regenerator-runtime', 'wasm-feature-detect', 'zlibjs')
NATIVE_NOTICES = {
    'emscripten': 'emscripten-core/emscripten/9eff02bc816c50ab0e3b70a3bd5b72a8dc2893a2/LICENSE',
    'giflib': 'mirrorer/giflib/fa37672085ce4b3d62c51627ab3c8cf2dda8009a/COPYING',
    'leptonica': 'DanBloomberg/leptonica/4af068b56a9674da915debea4ed7e1b9885b17e8/leptonica-license.txt',
    'libjpeg': 'LuaDist/libjpeg/6c0fcb8ddee365e7abc4d332662b06900612e923/README',
    'libpng': 'glennrp/libpng/a37d4836519517bdce6cb9d956092321eca3e73b/LICENSE',
    'libtiff': 'libsdl-org/libtiff/b51bb157123264e26d34c09cc673d213aea61fc7/COPYRIGHT',
    'libwebp': 'webmproject/libwebp/20ef03ee351d4ff03fc5ff3ec4804a879d1b9d5c/COPYING',
    'libwebp-patents': 'webmproject/libwebp/20ef03ee351d4ff03fc5ff3ec4804a879d1b9d5c/PATENTS',
    'openlibm': 'JuliaMath/openlibm/ae2d91698508701c83cab83714d42a1146dccf85/LICENSE.md',
    'tesseract': 'Balearica/tesseract/5a21eebeacd77dd181eec17317de7e3a20b7b9fb/LICENSE',
    'zlib': 'madler/zlib/21767c654d31d2dccdde4330529775c6c5fd5389/README',
}


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def download(url):
    with urllib.request.urlopen(url, timeout=45) as response:
        return response.read()


def raw(path):
    return download('https://raw.githubusercontent.com/' + path)


def npm(name, version, digest):
    url = f'https://registry.npmjs.org/{name}/-/{name}-{version}.tgz'
    data = download(url)
    if sha256(data) != digest:
        raise ValueError(f'Archive digest mismatch for {name} {version}')
    return tarfile.open(fileobj=io.BytesIO(data))


def collect_runtime():
    files = {}
    with npm('tesseract.js', '6.0.1', '4a208f2560a527ea9fc339ba2fdf125c13bca6638c194a149379601a1418d0ed') as js:
        for name in ('tesseract.min.js', 'worker.min.js', 'tesseract.min.js.LICENSE.txt', 'worker.min.js.LICENSE.txt'):
            files[name] = js.extractfile('package/dist/' + name).read()
        files['license/tesseract.js.txt'] = js.extractfile('package/LICENSE.md').read()
    with npm('tesseract.js-core', '6.1.2', '1b5863e7d912de9fc639222a38ede7876b2344565f8ad8d9527b242b0d793e24') as core:
        for name in ('tesseract-core-lstm', 'tesseract-core-simd-lstm'):
            files[name + '.wasm.js'] = core.extractfile('package/' + name + '.js').read()
            files[name + '.wasm'] = core.extractfile('package/' + name + '.wasm').read()
        files['license/tesseract.js-core.txt'] = core.extractfile('package/LICENSE').read()
    return files


def collect_browser_notices():
    lock = raw(f'naptha/tesseract.js/{JS}/package-lock.json')
    if sha256(lock) != 'd820863ec2beed9552b355a982ff51ee5726bf1c2717ca00eaf4c7d540b24a10':
        raise ValueError('Upstream package-lock digest mismatch')
    packages = json.loads(lock)['packages']

    def one(name):
        dep = packages['node_modules/' + name]
        data = download(dep['resolved'])
        digest = 'sha512-' + base64.b64encode(hashlib.sha512(data).digest()).decode()
        if digest != dep['integrity']:
            raise ValueError(f'Archive digest mismatch for {name}')
        with tarfile.open(fileobj=io.BytesIO(data)) as archive:
            license_path = next(n for n in archive.getnames() if re.fullmatch(r'package/(licen[cs]e(-MIT)?|copying)(\.(md|txt|rst))?', n, re.I))
            return 'license/' + name + '.txt', archive.extractfile(license_path).read()

    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        return dict(pool.map(one, BROWSER_MODULES))


def collect_models():
    base = f'tesseract-ocr/tessdata_fast/{MODELS}/'
    files = {'license/tessdata_fast.txt': raw(base + 'LICENSE')}
    for name in MODEL_NAMES:
        files[name + '.traineddata.gz'] = gzip.compress(raw(base + name + '.traineddata'), compresslevel=9, mtime=0)
    return files


def collect_native_notices():
    def one(item):
        name, path = item
        return 'license/' + name + '.txt', raw(path)
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        return dict(pool.map(one, NATIVE_NOTICES.items()))


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--restore', action='store_true', help='restore the pinned assets from the original distributions')
    restore = args.parse_args().restore
    expected = json.loads((ROOT / 'checksums.json').read_bytes())
    if restore:
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            jobs = [pool.submit(f) for f in (collect_runtime, collect_browser_notices, collect_models, collect_native_notices)]
            files = {name: data for job in jobs for name, data in job.result().items()}
        if set(files) != set(expected):
            raise ValueError('Upstream asset inventory differs from checksums.json')
    else:
        files = {name: (ROOT / name).read_bytes() for name in expected}
    for name, data in files.items():
        # gzip encoders vary by platform. Verify original model bytes inside the container.
        content = gzip.decompress(data) if name.endswith('.gz') else data
        if sha256(content) != expected[name]:
            raise ValueError(f'Asset digest mismatch: {name}')
    if restore:
        for name, data in files.items():
            path = ROOT / name
            path.parent.mkdir(exist_ok=True, parents=True)
            temporary = path.with_name(path.name + '.partial')
            temporary.write_bytes(data)
            temporary.replace(path)
    print(f'Verified {len(files)} OCR assets and notices, including the original uncompressed model weights.')


if __name__ == '__main__':
    main()
