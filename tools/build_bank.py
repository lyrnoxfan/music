"""Extract a web-sized instrument bank from FluidR3_GM.sf2 (MIT, Frank Wen).

For every instrument a few samples are chosen across its playing range, looped
where the source loops, resampled to 22.05 kHz and normalised per instrument.
The nine original workshop patches from build_samples.py are merged into the
same manifest, so the player sees one bank.

    python3 tools/build_bank.py --sf2 /usr/share/sounds/sf2/FluidR3_GM.sf2
"""
import argparse, hashlib, io, json, math, struct, wave
from pathlib import Path

import numpy as np

RATE = 22050
TARGET = dict(lead=[52, 62, 72, 82], harmony=[45, 57, 69, 79], bass=[36, 44, 52], drum=[36])
MAX_SECONDS = 1.9
# id: [GM bank, program, Chinese name, role, colour, sustained (block chords instead of broken ones)]
INSTRUMENTS = {
    'flute': [0, 73, '长笛', 'lead', '#5b8fb9', 1], 'piccolo': [0, 72, '短笛', 'lead', '#7fb6d9', 1], 'recorder': [0, 74, '竖笛', 'lead', '#a58a5b', 1],
    'panflute': [0, 75, '排箫', 'lead', '#9a8fc2', 1], 'whistle': [0, 78, '口哨', 'lead', '#c9d3b8', 1], 'violin': [0, 40, '小提琴', 'lead', '#a75b41', 1],
    'fiddle': [0, 110, '民间提琴', 'lead', '#c07a4a', 1], 'altosax': [0, 65, '中音萨克斯', 'lead', '#b8863b', 1], 'tenorsax': [0, 66, '次中音萨克斯', 'lead', '#9c6a2f', 1],
    'trumpet': [0, 56, '小号', 'lead', '#d9a441', 1], 'frenchhorn': [0, 60, '圆号', 'lead', '#b58a4e', 1], 'clarinet': [0, 71, '单簧管', 'lead', '#6b5b4b', 1],
    'oboe': [0, 68, '双簧管', 'lead', '#8a7050', 1], 'shakuhachi': [0, 77, '尺八', 'lead', '#8c8f6a', 1], 'harmonica': [0, 22, '口琴', 'lead', '#6f8fb0', 1],
    'musicbox': [0, 10, '八音盒', 'lead', '#d8c3e8', 0], 'celesta': [0, 8, '钢片琴', 'lead', '#b9c8dd', 0], 'glockenspiel': [0, 9, '钟琴', 'lead', '#8fb2d9', 0],
    'vibraphone': [0, 11, '颤音琴', 'lead', '#8aa9a0', 0], 'marimba': [0, 12, '马林巴', 'lead', '#a3704a', 0], 'xylophone': [0, 13, '木琴', 'lead', '#b9855a', 0],
    'tubularbells': [0, 14, '管钟', 'lead', '#6b7fa3', 0], 'koto': [0, 107, '日本筝', 'lead', '#c2574a', 0], 'kalimba': [0, 108, '卡林巴', 'lead', '#9b8bb5', 0],
    'sitar': [0, 104, '锡塔琴', 'lead', '#c7963f', 0], 'agogo': [0, 113, '阿哥哥铃', 'lead', '#d0a060', 0], 'steeldrums': [0, 114, '钢鼓', 'lead', '#6aa0b8', 0],
    'piano': [0, 0, '钢琴', 'harmony', '#426554', 0], 'brightpiano': [0, 1, '亮音钢琴', 'harmony', '#5d8a72', 0], 'rhodes': [0, 4, '电钢琴', 'harmony', '#4e6c8b', 0],
    'harpsichord': [0, 6, '大键琴', 'harmony', '#8a6a4a', 0], 'nylon': [0, 24, '尼龙吉他', 'harmony', '#a36547', 0], 'steel': [0, 25, '钢弦吉他', 'harmony', '#c08a5a', 0],
    'banjo': [0, 105, '班卓琴', 'harmony', '#b8703a', 0], 'harp': [0, 46, '竖琴', 'harmony', '#b59ad1', 0],
    'strings': [0, 48, '弦乐合奏', 'harmony', '#8d5a5a', 1], 'slowstrings': [0, 49, '慢弦乐', 'harmony', '#a06a6a', 1], 'synthstrings': [0, 50, '合成弦乐', 'harmony', '#8f7fb0', 1],
    'choir': [0, 52, '人声啊', 'harmony', '#c9a0a0', 1], 'oohs': [0, 53, '人声呜', 'harmony', '#b98fa0', 1], 'organ': [0, 16, '爵士风琴', 'harmony', '#7a8f5a', 1],
    'churchorgan': [0, 19, '教堂管风琴', 'harmony', '#6b6f93', 1], 'accordion': [0, 21, '手风琴', 'harmony', '#a35b6a', 1], 'brass': [0, 61, '铜管合奏', 'harmony', '#c79a3b', 1],
    'synthbrass': [0, 62, '合成铜管', 'harmony', '#d0a24a', 1], 'warmpad': [0, 89, '暖色铺底', 'harmony', '#b58fb5', 1], 'newage': [0, 88, '幻想铺底', 'harmony', '#7fb0b8', 1],
    'woodblock': [0, 115, '木鱼', 'lead', '#8a6a4a', 0], 'tinklebell': [0, 112, '铃铛', 'lead', '#d8c3e8', 0], 'squarelead': [0, 80, '方波主音', 'lead', '#5aa0a8', 1], 'sawlead': [0, 81, '锯齿波主音', 'lead', '#5a8fb0', 1],
    'upright': [0, 32, '低音提琴', 'bass', '#536353', 0], 'fingbass': [0, 33, '指弹贝斯', 'bass', '#4a6a7a', 0], 'pickbass': [0, 34, '拨片贝斯', 'bass', '#5a7a5a', 0],
    'synthbass1': [0, 38, '合成贝斯一', 'bass', '#6a5a9a', 0], 'synthbass2': [0, 39, '合成贝斯二', 'bass', '#7a5a8a', 0], 'cello': [0, 42, '大提琴', 'bass', '#8a5a4a', 1],
    'tuba': [0, 58, '大号', 'bass', '#8a7a4a', 1], 'bassoon': [0, 70, '巴松', 'bass', '#6a5a3a', 1],
    'drumkick': [128, 36, '底鼓', 'drum', '#6b6252'], 'drumsnare': [128, 38, '军鼓', 'drum', '#6b6252'], 'drumhat': [128, 42, '闭合踩镲', 'drum', '#6b6252'],
    'drumopenhat': [128, 46, '开放踩镲', 'drum', '#6b6252'], 'drumlowtom': [128, 45, '低嗵鼓', 'drum', '#6b6252'], 'drumhitom': [128, 50, '高嗵鼓', 'drum', '#6b6252'],
    'drumcrash': [128, 49, '吊镲', 'drum', '#6b6252'], 'drumride': [128, 51, '叮叮镲', 'drum', '#6b6252'], 'drumtamb': [128, 54, '铃鼓', 'drum', '#6b6252'],
    'drumcowbell': [128, 56, '牛铃', 'drum', '#6b6252'], 'drumshaker': [128, 70, '沙锤', 'drum', '#6b6252'], 'drumclap': [128, 39, '拍手', 'drum', '#6b6252'], 'drumtimpani': [128, 47, '定音鼓', 'drum', '#6b6252'],
}


def parse(data):
    assert data[:4] == b'RIFF' and data[8:12] == b'sfbk', 'not a SoundFont 2 file'
    chunks, at = {}, 12
    while at < len(data):
        name, size = data[at:at + 4], struct.unpack('<I', data[at + 4:at + 8])[0]
        body = data[at + 8:at + 8 + size]
        if name == b'LIST':
            kind, sub = body[:4], 4
            while sub < len(body):
                n, s = body[sub:sub + 4], struct.unpack('<I', body[sub + 4:sub + 8])[0]
                chunks[(kind, n)] = body[sub + 8:sub + 8 + s]
                sub += 8 + s + (s & 1)
        else:
            chunks[name] = body
        at += 8 + size + (size & 1)
    return chunks


def records(chunk, fmt):
    return list(struct.iter_unpack('<' + fmt, chunk))


WORKSHOP = ('felt', 'wood', 'glass', 'pluck', 'bass', 'air', 'kick', 'snare', 'hat')
INSTRUMENT, KEY_RANGE, START, LOOP_START, LOOP_END, END, START_OFFSET, END_OFFSET, SAMPLE, ROOT_KEY = 41, 43, 54, 45, 50, 51, 54, 51, 53, 58


def build(sf2, out):
    chunks = parse(Path(sf2).read_bytes())
    phdr = records(chunks[(b'pdta', b'phdr')], '20sHHHIII')
    pbag = records(chunks[(b'pdta', b'pbag')], 'HH')
    pgen = records(chunks[(b'pdta', b'pgen')], 'HH')
    inst = records(chunks[(b'pdta', b'inst')], '20sH')
    ibag = records(chunks[(b'pdta', b'ibag')], 'HH')
    igen = records(chunks[(b'pdta', b'igen')], 'HH')
    shdr = records(chunks[(b'pdta', b'shdr')], '20sIIIIIBBHH')
    pcm = np.frombuffer(chunks[(b'sdta', b'smpl')], '<i2')
    signed = lambda v: v - 65536 if v >= 32768 else v

    def zones(bags, gens, lo, hi):
        for i in range(lo, hi):
            a, b = bags[i][0], bags[i + 1][0] if i + 1 < len(bags) else len(gens)
            yield {op: val for op, val in gens[a:b]}

    def sample_for(bank, program, note):
        """The instrument zone a preset uses for a note, honouring key ranges on both levels."""
        # Percussion lives in one bank-128 preset; the drum is chosen by its key.
        key = program if bank == 128 else None
        for p, preset in enumerate(phdr[:-1]):
            if preset[2] != bank or preset[1] != (0 if key else program):
                continue
            for z in zones(pbag, pgen, preset[3], phdr[p + 1][3]):
                if key and KEY_RANGE in z and not z[KEY_RANGE] & 255 <= key <= z[KEY_RANGE] >> 8:
                    continue
                if KEY_RANGE in z and not z[KEY_RANGE] & 255 <= note <= z[KEY_RANGE] >> 8:
                    continue
                if INSTRUMENT not in z:
                    continue
                ix = z[INSTRUMENT]
                for iz in zones(ibag, igen, inst[ix][1], inst[ix + 1][1]):
                    if KEY_RANGE in iz and not iz[KEY_RANGE] & 255 <= note <= iz[KEY_RANGE] >> 8:
                        continue
                    if SAMPLE in iz:
                        return iz
        return None

    def tone(x):
        """22.05 kHz, at most MAX_SECONDS long, with a smooth start and end."""
        y = np.convolve(x, np.ones(6) / 6, mode='same')[::2].copy()[:int(RATE * MAX_SECONDS)]
        tail = min(int(len(y) * .1), 2000)
        y[-tail:] *= np.linspace(1, 0, tail)
        y[:32] *= np.linspace(0, 1, 32)
        return y

    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    for stale in out.glob('*.wav'):
        if stale.stem.split('-')[0] not in WORKSHOP:
            stale.unlink()
    files = []
    for path in sorted(out.glob('*.wav')):
        if path.stem.split('-')[0] in WORKSHOP:
            raw = path.read_bytes(); files.append(dict(id=path.stem, bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest()))
    patches = [dict(id=i, name=n, role=r, color='#6b6252' if r == 'drum' else c, sustained=s, roots=sorted({int(f['id'].split('-')[1]) for f in files if f['id'].split('-')[0] == i}), gm=g)
                   for i, n, r, c, g, s in [('felt', '毡音钢琴', 'lead', '#426554', 0, 0), ('wood', '木片琴', 'lead', '#a36547', 12, 0), ('glass', '玻璃钟', 'lead', '#4e6c8b', 9, 0), ('pluck', '拨弦', 'harmony', '#75638a', 24, 0), ('bass', '圆低音', 'bass', '#536353', 32, 0), ('air', '风琴', 'harmony', '#8d6a73', 19, 1), ('kick', '底鼓', 'drum', '', 36, 0), ('snare', '沙鼓', 'drum', '', 38, 0), ('hat', '细镲', 'drum', '', 42, 0)]]
    for name, (bank, program, cn, role, color, *rest) in INSTRUMENTS.items():
        sustained = bool(rest[0]) if rest else False
        peak, samples = 0, []
        for note in (TARGET[role] if bank != 128 else [program]):
            z = sample_for(bank, program, note)
            if z is None:
                continue
            s = shdr[z[SAMPLE]]
            start = s[1] + z.get(54, 0) + 32768 * z.get(4, 0)
            end = s[2] + signed(z.get(51, 0)) + 32768 * z.get(5, 0)
            loop_start, loop_end = s[3] + z.get(45, 0), s[4] + z.get(50, 0)
            x = pcm[start:end].astype(np.float64) / 32768
            # Sustained notes loop in the source: repeat the loop until the note can ring.
            if loop_end - loop_start > 64 and loop_end <= len(x) and len(x) < RATE * MAX_SECONDS:
                head, loop = x[:loop_start], x[loop_start:loop_end]
                need = int(44100 * MAX_SECONDS) - len(head)
                x = np.concatenate([head, np.tile(loop, math.ceil(need / len(loop)))[:need]])
            root = z[ROOT_KEY] if ROOT_KEY in z and z[ROOT_KEY] < 128 else (s[6] if s[6] < 128 else note)
            if root in [r for r, _ in samples]:
                continue
            y = tone(x); peak = max(peak, float(np.abs(y).max())); samples.append((root, y))
        if not samples:
            print('skip', name); continue
        entries = []
        for root, y in samples:
            buf = io.BytesIO()
            with wave.open(buf, 'wb') as handle:
                handle.setnchannels(1), handle.setsampwidth(2), handle.setframerate(RATE)
                handle.writeframes((np.clip(y / peak * .5, -1, 1) * 32760).astype('<i2').tobytes())
            raw = buf.getvalue(); id_ = f'{name}-{root}'
            (out / f'{id_}.wav').write_bytes(raw)
            files.append(dict(id=id_, bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())); entries.append(root)
        patches.append(dict(id=name, name=cn, role=role, color=color, sustained=sustained, roots=sorted(entries), gm=program))
    ids = [f['id'] for f in files]
    assert len(ids) == len(set(ids)), 'duplicate sample ids'
    manifest = dict(rate=RATE, files=files, patches=patches, source=dict(fluid='FluidR3_GM, Frank Wen, MIT License', workshop='Echo Workshop oscillators, MIT License'))
    (out / 'manifest.js').write_text('/* Generated by tools/build_bank.py. */\nconst SampleBank = ' + json.dumps(manifest, ensure_ascii=False, separators=(',', ':')) + ';\nif (typeof module !== "undefined") module.exports = SampleBank;\n')
    return len(files), len(patches)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--sf2', default='/usr/share/sounds/sf2/FluidR3_GM.sf2')
    parser.add_argument('--out', default='samples')
    args = parser.parse_args()
    count, patches = build(args.sf2, args.out)
    print(f'{patches} instruments, {count} samples -> {args.out}/manifest.js')
