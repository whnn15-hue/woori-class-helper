"""Compare the primary Windows icon group's image resources to the source ICO."""
from pathlib import Path
import struct

import pefile


def source_frames(path):
    data = path.read_bytes()
    count = struct.unpack_from("<H", data, 4)[0]
    frames = []
    for i in range(count):
        size, offset = struct.unpack_from("<II", data, 6 + 16*i + 8)
        frames.append(data[offset:offset+size])
    return frames


def package_frames(path):
    with pefile.PE(path, fast_load=True) as pe:
        pe.parse_data_directories(directories=[pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_RESOURCE"]])
        types = {entry.id: entry.directory.entries for entry in pe.DIRECTORY_ENTRY_RESOURCE.entries}
        def payload(entry):
            resource = entry.directory.entries[0].data.struct
            return pe.get_data(resource.OffsetToData, resource.Size)
        icons = {entry.id: entry for entry in types[3]}
        group = payload(types[14][0])
        count = struct.unpack_from("<H", group, 4)[0]
        return [payload(icons[struct.unpack_from("<H", group, 6 + i*14 + 12)[0]]) for i in range(count)]


packages = list(Path("dist").glob("*.exe"))
assert len(packages) == 2, packages
expected = source_frames(Path("build/icon.ico"))
for package in packages:
    actual = package_frames(package)
    assert set(actual) == set(expected), f"{package}: embedded icon frames differ from build/icon.ico"
