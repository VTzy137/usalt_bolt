import argparse
import hashlib
import json
import re
import shutil
import tarfile
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen

RELEASE = "https://api.github.com/repos/VTzy137/usalt_bolt/releases/tags/website-build"
ASSET = "https://github.com/VTzy137/usalt_bolt/releases/download/website-build/website.tar.gz"
DIGEST = re.compile(r"[0-9a-f]{64}")


def request(url):
    headers = {"User-Agent": "usalt-bolt-website"}
    return urlopen(Request(url, headers=headers), timeout=25)


def stage(archive, site):
    site.mkdir(mode=0o755)
    with tarfile.open(archive, "r:gz") as tar:
        for entry in tar:
            if not (entry.isfile() or entry.isdir()):
                raise ValueError(f"Unexpected archive entry type: {entry.name}")
            tar.extract(entry, site, filter="data")
    if not ((site / "index.html").is_file() and (site / "hotay" / "map.json").is_file()):
        raise ValueError("Website release is missing its entry point or map.")
    revision = (site / "build-revision.txt").read_text().strip()
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("Website release has no valid Git revision.")
    return revision


def deploy(root):
    with request(RELEASE) as response:
        assets = json.load(response)["assets"]
    asset = next((item for item in assets if item["name"] == "website.tar.gz" and item["state"] == "uploaded"), None)
    if asset is None:
        raise RuntimeError("GitHub has no complete website release yet.")
    digest = (asset.get("digest") or "").removeprefix("sha256:")
    if not DIGEST.fullmatch(digest) or asset.get("browser_download_url") != ASSET:
        raise ValueError("GitHub release asset is missing its SHA-256 digest or has a different URL.")

    releases = root / "releases"
    releases.mkdir(exist_ok=True)
    target = releases / digest
    current = root / "current"
    if current.is_symlink() and current.resolve() == target:
        print("Website is already current.")
        return

    with tempfile.TemporaryDirectory(dir=releases) as tmp:
        archive = Path(tmp) / "website.tar.gz"
        with request(ASSET) as response, archive.open("wb") as output:
            shutil.copyfileobj(response, output)
        with archive.open("rb") as source:
            actual = hashlib.file_digest(source, "sha256").hexdigest()
        if actual != digest:
            raise ValueError("Downloaded build differs from the GitHub release digest.")
        site = Path(tmp) / "site"
        revision = stage(archive, site)
        if not target.is_dir():
            site.rename(target)
        link = Path(tmp) / "next"
        link.symlink_to(Path("releases") / digest)
        link.replace(current)

    builds = sorted(
        (path for path in releases.iterdir() if DIGEST.fullmatch(path.name) and not path.is_symlink() and path.is_dir()),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )
    for old in [path for path in builds if path != target][2:]:
        shutil.rmtree(old)
    print(f"Deployed {revision}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Deploy the verified static build from the public GitHub release.")
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    deploy(args.root)
