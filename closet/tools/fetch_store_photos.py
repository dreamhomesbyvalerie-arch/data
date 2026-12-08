#!/usr/bin/env python3
"""Download the store photos Valet saved for pieces that don't have a photo yet.

Inside Claude, the Valet page can't load images from store websites, so Claude copies them in:

  1. ArtifactData `list` the artifact's `items` collection with `out_dir` (one JSON file per piece).
  2. python3 closet/tools/fetch_store_photos.py <out_dir>/items <download_dir>
     -> downloads each piece's store photo (larger copy first, then the email's original size)
        and writes <download_dir>/manifest.json: [{id, version, file, url}], plus the image hosts
        the network refused (allow those exact hosts on the session's environment, then rerun).
  3. Look at the photos (each should show its piece), then Artifact publish with `url`, `asset: true`
     and `file_paths` (up to 25 per call; copy them under the working directory first, outside git).
  4. ArtifactData `batch` update each piece: photo = {a: <asset id>, u: <asset url>, from: "store"},
     pinned with if_version from the manifest.

Only the photo printed in the store's own order email is used; nothing is generated.
"""
import json, os, sys, urllib.request, urllib.error
from urllib.parse import urlparse

def main(items_dir, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    done, refused, failed = [], set(), []
    for name in sorted(os.listdir(items_dir)):
        if not name.endswith('.json'):
            continue
        doc = json.load(open(os.path.join(items_dir, name)))
        piece = doc.get('data', doc)
        if piece.get('photo') or not piece.get('retailerImg'):
            continue
        pid = doc.get('id') or name[:-5]
        got = None
        for url in [piece['retailerImg'], piece.get('retailerImgOrig')]:
            if not url:
                continue
            try:
                req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Valet photo copy)'})
                with urllib.request.urlopen(req, timeout=20) as r:
                    kind = r.headers.get('Content-Type', '')
                    body = r.read()
                if not kind.startswith('image/') or len(body) < 800:
                    continue
                ext = {'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif'}.get(kind.split(';')[0], 'jpg')
                path = os.path.join(out_dir, f'{pid}.{ext}')
                open(path, 'wb').write(body)
                try:  # stores often serve 2-4k px originals; 1000 px is plenty on a phone
                    from PIL import Image
                    im = Image.open(path).convert('RGB')
                    if max(im.size) > 1000:
                        im.thumbnail((1000, 1000)); path = os.path.join(out_dir, f'{pid}.jpg'); im.save(path, 'JPEG', quality=86, optimize=True)
                except Exception:
                    pass
                got = {'id': pid, 'version': doc.get('version'), 'file': path, 'url': url, 'name': piece.get('name')}
                break
            except urllib.error.URLError as e:
                if 'Tunnel connection failed: 403' in str(e) or '403' in str(getattr(e, 'reason', '')):
                    refused.add(urlparse(url).hostname)
            except Exception:
                pass
        if got:
            done.append(got)
        else:
            failed.append({'id': pid, 'name': piece.get('name'), 'url': piece['retailerImg']})
    json.dump({'downloaded': done, 'refused_hosts': sorted(refused), 'failed': failed}, open(os.path.join(out_dir, 'manifest.json'), 'w'), indent=1)
    print(f'downloaded {len(done)}, failed {len(failed)}, hosts to allow: {", ".join(sorted(refused)) or "none"}')

if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
