"""Install a checksum-verified multilingual Whisper model on a DawaGhar server."""
import argparse
import hashlib
from pathlib import Path
import tempfile
from urllib.request import urlopen

SMALL_FILES = {
    "model.bin": (483546902, "3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671"),
    "config.json": (2370, "e5047537059bd8f182d9ca64c470201585015187"),
    "tokenizer.json": (2203239, "7818adb6de9fa3064d3ff81226fdd675be1f6344"),
    "vocabulary.txt": (459861, "c9074644d9d1205686f16d411564729461324b75"),
}
MODELS = {
    "small": ("Systran/faster-whisper-small","536b0662742c02347bc0e980a01041f333bce120",SMALL_FILES),
    "turbo": ("mobiuslabsgmbh/faster-whisper-large-v3-turbo","0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf",{
        "model.bin": (1617884929,"e76620f83d5f5b69efd3d87e3dc180c1bd21df9fbebacfd4335e5e1efcc018da"),
        "config.json": (2263,"0351d1d6870005e865747b781b5d7c23ea0459cd"),
        "preprocessor_config.json": (340,"931c77a740890c46365c7ae0c9d350ba3cca908f"),
        "tokenizer.json": (2710337,"17456db595adc78a973f97d69d8cb50bc87c0b1c"),
        "vocabulary.json": (1068114,"0adcd01e7c237205d593b707e66dd5d7bc785d2d"),
    }),
}


def verify(path, size, expected):
    if not path.is_file() or path.stat().st_size != size:
        return False
    digest = hashlib.sha256() if len(expected) == 64 else hashlib.sha1(f"blob {size}\0".encode())
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest() == expected


def prepare(directory,model="small"):
    repo,revision,files = MODELS[model]
    directory.mkdir(parents=True, exist_ok=True)
    for name, (size, expected) in files.items():
        destination = directory / name
        if not verify(destination, size, expected):
            endpoint = "resolve" if len(expected) == 64 else "raw"
            url = f"https://huggingface.co/{repo}/{endpoint}/{revision}/{name}"
            with tempfile.NamedTemporaryFile(dir=directory, delete=False) as temp:
                partial = Path(temp.name)
            try:
                with urlopen(url, timeout=100) as response, partial.open("wb") as output:
                    for chunk in iter(lambda: response.read(1024 * 1024), b""):
                        output.write(chunk)
                if not verify(partial, size, expected):
                    raise ValueError(f"Incomplete or different model file: {name}")
                partial.replace(destination)
            finally:
                partial.unlink(missing_ok=True)
        print(f"Verified {name}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model",choices=MODELS,default="small")
    parser.add_argument("--directory", type=Path)
    args = parser.parse_args()
    directory = args.directory or Path(__file__).resolve().parents[1]/".local"/("whisper-"+args.model)
    prepare(directory,args.model)
