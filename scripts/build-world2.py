"""Generates World 2 level JSON. Usage: python scripts/build-world2.py src/levels/world2"""
import json
import sys

LEGEND = {"#": "solid", "=": "oneway", "^": "spike", "S": "spring", "0": "bit0", "1": "bit1"}


class Grid:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.g = [["."] * w for _ in range(h)]

    def put(self, x, y, c):
        assert 0 <= x < self.w and 0 <= y < self.h, (x, y)
        self.g[y][x] = c

    def hline(self, x0, x1, y, c):
        for x in range(x0, x1 + 1):
            self.put(x, y, c)

    def vline(self, x, y0, y1, c):
        for y in range(y0, y1 + 1):
            self.put(x, y, c)

    def rect(self, x0, y0, x1, y1, c):
        for y in range(y0, y1 + 1):
            self.hline(x0, x1, y, c)

    def rows(self):
        return ["".join(r) for r in self.g]


def coin(x, y):
    return {"type": "coin", "x": x, "y": y}


def packet(x, y, letter):
    return {"type": "pickup.packet", "x": x, "y": y, "letter": letter}


def firewall(x, y, length, vertical=True, on=1300, off=1600, offset=0):
    return {"type": "hazard.firewall", "x": x, "y": y, "length": length, "vertical": vertical,
            "onMs": on, "offMs": off, "offsetMs": offset}


def level(lid, name, start, grid, objects, hint):
    return {"id": lid, "world": 2, "name": name, "theme": "archive",
            "playerStart": {"x": start[0], "y": start[1]}, "legend": LEGEND,
            "hint": hint, "map": grid.rows(), "objects": objects}


# ------------------------------------------------------------------ 2-1
def boot_sector():
    G = Grid(60, 17)
    G.rect(0, 15, 59, 16, "#")
    G.hline(12, 17, 15, "0"); G.hline(12, 17, 16, ".")          # bit0 bridge (solid at start)
    G.vline(24, 8, 14, "0")                                      # bit0 wall: flip to pass
    G.hline(26, 31, 15, "1"); G.hline(26, 31, 16, ".")          # bit1 bridge: needs state 1
    G.rect(40, 15, 51, 16, ".")                                  # mid-air flip pit
    G.hline(42, 44, 13, "0")
    G.hline(47, 49, 12, "1")
    # secret: hop on the step, then the one-way ledge beside the wall holds the I packet
    G.put(19, 14, "#")
    G.hline(20, 23, 11, "=")
    objs = [
        {"type": "npc.oracle", "x": 6, "y": 14, "name": "Oracle", "lines": [
            "> BOOT OK. The archive is corrupted. Only one bit can be real.",
            "Blue 0-blocks are solid now. Press X and pink 1-blocks take over.",
            "You can flip in mid-air. You can't flip blocks into yourself."]},
        packet(9, 14, "B"),
        coin(14, 13), coin(15, 13),
        packet(21, 10, "I"),                    # on the secret ledge
        coin(28, 13), coin(29, 13),
        {"type": "enemy.walker", "x": 35, "y": 14},
        {"type": "checkpoint", "x": 37, "y": 14},
        coin(43, 11), packet(48, 10, "T"),
        {"type": "goal", "x": 57, "y": 14},
        {"type": "pickup.card", "x": 46, "y": 10},  # mid-air over the flip pit
    ]
    return level("2-1", "Boot Sector", (2, 13), G, objs,
                 "Press X to Bit Flip: blue 0-blocks and pink 1-blocks swap between solid and ghost.")


# ------------------------------------------------------------------ 2-2
def firewall_corridor():
    G = Grid(92, 17)
    G.rect(0, 15, 91, 16, "#")
    # A: lone gate. Ceiling makes it unjumpable: wait for the beam to drop.
    G.rect(12, 6, 18, 8, "#")
    # B: mid-air flip over a pit
    G.rect(22, 15, 28, 16, ".")
    G.hline(22, 24, 15, "0")
    G.hline(26, 28, 15, "1")
    # C: alternating double gate with a safe pocket between
    G.rect(32, 6, 41, 8, "#")
    # D: bug arena with a bit1 crusher shelf: bugs walking under ghost 1s get crushed
    G.hline(52, 55, 14, "1")
    G.hline(57, 59, 12, "0")                # card ledge: jump off the 1-shelf, flip to land
    # E: pit with bit stepping stones under a ceiling laser
    G.rect(63, 15, 74, 16, ".")
    G.hline(64, 66, 12, "0")
    G.hline(69, 71, 11, "1")
    # F: final fast gate
    G.rect(80, 6, 84, 9, "#")
    objs = [
        {"type": "npc.oracle", "x": 5, "y": 14, "name": "Oracle", "lines": [
            "> FIREWALL ACTIVE. Red beams burn anything they touch.",
            "They flicker before they fire. Watch one cycle, then move.",
            "Bugs blink toward you when you get close. Stomp them first."]},
        coin(8, 13),
        firewall(15, 8, 8, on=1300, off=1700),
        packet(14, 14, "B"),
        coin(23, 13), packet(27, 12, "Y"),
        {"type": "checkpoint", "x": 30, "y": 14},
        firewall(34, 8, 8, on=1500, off=1500, offset=0),
        firewall(39, 8, 8, on=1500, off=1500, offset=1500),
        packet(36, 14, "T"), coin(37, 14),
        {"type": "enemy.bug", "x": 50, "y": 14, "range": 5},
        {"type": "enemy.bug", "x": 58, "y": 14, "range": 5},
        coin(53, 12), coin(54, 12),
        {"type": "checkpoint", "x": 61, "y": 14},
        firewall(63, 8, 12, vertical=False, on=1000, off=1600),
        coin(65, 10), packet(70, 9, "E"),
        firewall(82, 9, 7, on=900, off=1200, offset=400),
        coin(86, 13), coin(87, 13),
        {"type": "goal", "x": 89, "y": 14},
        {"type": "pickup.card", "x": 58, "y": 11},
    ]
    return level("2-2", "Firewall Corridor", (2, 13), G, objs,
                 "Firewalls flicker before they fire. Wait for the gap, then go.")


# ------------------------------------------------------------------ 2-3
def kernel_climb():
    W, H, o = 40, 42, 2  # o: rows shifted down so the top ledge has headroom
    G = Grid(W, H)
    G.rect(0, 40, W - 1, 41, "#")
    G.vline(0, 0, 41, "#"); G.vline(W - 1, 0, 41, "#")
    G.hline(13, 29, 39, "^")                     # spikes under the bit tiers: falls matter
    G.hline(8, 12, 35 + o, "=")                  # tier 1
    G.hline(14, 17, 32 + o, "0")                 # tier 2
    G.hline(20, 23, 29 + o, "1")                 # tier 3 (flip in the air)
    G.hline(26, 29, 26 + o, "0")                 # tier 4 (flip again)
    G.hline(35, 37, 22 + o, "1")                 # card perch above the bug ledge
    G.hline(30, 38, 24 + o, "#")                 # tier 5: bug ledge + checkpoint (2 up: side approach)
    G.hline(24, 28, 21 + o, "=")                 # tier 6
    G.hline(18, 22, 19 + o, "#"); G.put(19, 18 + o, "S")  # spring pad (launch ~6.6 tiles: maxFall caps it)
    G.hline(15, 23, 13 + o, "=")                 # tier 8: spring lands here
    G.hline(9, 12, 10 + o, "1")                  # tier 9
    G.hline(3, 6, 7 + o, "0")                    # tier 10 (2-tile run-up gap each side)
    G.hline(9, 16, 4 + o, "#")                   # summit
    objs = [
        {"type": "npc.oracle", "x": 4, "y": 37 + o, "name": "Oracle", "lines": [
            "> KERNEL ACCESS. The exit is at the top of the stack.",
            "Flip in mid-air: jump on one color, land on the other.",
            "The spring fires through the laser. Launch when it's dark."]},
        packet(10, 34 + o, "D"),
        packet(15, 31 + o, "E"),
        packet(21, 28 + o, "C"),
        coin(27, 25 + o), coin(28, 25 + o),
        {"type": "checkpoint", "x": 31, "y": 23 + o},
        {"type": "enemy.bug", "x": 36, "y": 23 + o, "range": 4},
        packet(37, 23 + o, "O"),
        coin(25, 20 + o), coin(26, 20 + o),
        firewall(12, 16 + o, 14, vertical=False, on=1000, off=1800),
        {"type": "checkpoint", "x": 22, "y": 12 + o},
        packet(16, 12 + o, "D"),
        coin(10, 9 + o), coin(11, 9 + o),
        packet(4, 6 + o, "E"),
        {"type": "goal", "x": 14, "y": 3 + o},
        {"type": "pickup.card", "x": 36, "y": 19 + o},
    ]
    return level("2-3", "Kernel Climb", (3, 37 + o), G, objs,
                 "Climb the stack. Collect D-E-C-O-D-E to decode the kernel.")


if __name__ == "__main__":
    out = sys.argv[1]
    for lv in (boot_sector(), firewall_corridor(), kernel_climb()):
        with open(f"{out}/{lv['id']}.json", "w", encoding="utf-8") as f:
            f.write(json.dumps(lv, indent=2) + "\n")
        print(lv["id"], f"{len(lv['map'][0])}x{len(lv['map'])}")
        print("\n".join(lv["map"]))
