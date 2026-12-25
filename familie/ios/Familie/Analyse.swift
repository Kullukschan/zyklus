import Foundation

/// Auswertung der Messwerte, Zeile für Zeile gleich wie `Analyse.java` der Android-App.
/// Ton: 16 kHz mono in Rahmen zu 50 ms. Bewegung: Beschleunigung in m/s².
enum Analyse {
    static let rate = 16000, frame = 800, perSec = 20

    /// Erkennt Schnarchen: wiederkehrende, tieffrequente, 0,3 bis 2,5 s lange Laute im Atemabstand (2 bis 7 s).
    struct Snore {
        private var floor = -1.0, lp1 = 0.0, lp2 = 0.0
        private var len = 0, silent = 0
        private var lowSum = 0.0, allSum = 0.0
        private var frames = 0, lastR = 0, gapR = 0
        private var starts = [0, 0, 0, 0]
        private(set) var lastDb = 0.0
        /// ein Laut, der nicht nach Atem klingt (Rascheln, Husten), ging gerade zu Ende
        private(set) var rustle = false

        /// true, sobald ein Laut endet, der zusammen mit den vorigen ein Schnarchmuster ergibt
        mutating func add(_ b: ArraySlice<Int16>) -> Bool {
            var all = 0.0, low = 0.0
            for s in b {
                let x = Double(s)
                lp1 += 0.22 * (x - lp1); lp2 += 0.22 * (lp1 - lp2) // etwa 600 Hz Tiefpass
                all += x * x; low += lp2 * lp2
            }
            let rms = (all / Double(max(1, b.count))).squareRoot()
            lastDb = 20 * log10(max(1, rms))
            if floor < 0 { floor = rms }
            // Grundrauschen: fällt schnell, steigt langsam
            floor += (rms < floor ? 0.2 : 0.0015) * (rms - floor)
            let loud = rms > max(60, floor * 2.2)
            frames += 1; rustle = false
            if loud {
                if len == 0 { lowSum = 0; allSum = 0 }
                len += 1; silent = 0; lowSum += low; allSum += all
                return false
            }
            if len > 0 { silent += 1; if silent < 3 { return false } } // kurze Lücke im Laut
            var hit = false
            if len > 0 {
                let share = allSum > 0 ? lowSum / allSum : 0
                let breath = len >= perSec * 3 / 10 && len <= perSec * 5 / 2 && share > 0.45
                if breath {
                    starts.removeFirst(); starts.append(frames - len)
                    hit = starts[1] > 0 && Self.ok(starts[2] - starts[1]) && Self.ok(starts[3] - starts[2])
                } else if len >= 2 {
                    // gleichmäßig im Atemabstand ist Atmen, keine Bewegung
                    let g = frames - lastR, even = Self.ok(g) && abs(g - gapR) <= gapR / 4
                    rustle = !even; gapR = g; lastR = frames
                }
                len = 0; silent = 0
            }
            return hit
        }
        private static func ok(_ d: Int) -> Bool { d >= perSec * 2 && d <= perSec * 7 }
    }

    /// Erkennt, dass es im Zimmer deutlich lauter wird als sonst: mindestens etwa eine halbe Sekunde Lautes innerhalb weniger Sekunden.
    struct Loud {
        private var floor = -1.0, sum = 0.0
        mutating func add(_ rms: Double) -> Bool {
            if floor < 0 { floor = rms }
            floor += (rms < floor ? 0.2 : 0.0015) * (rms - floor)
            sum = sum * 0.97 + (rms > max(120, floor * 3.5) ? 1 : 0)
            return sum >= 8
        }
    }

    /// 16 Bit auf 8 Bit nach G.711 µ-law
    static func ulaw(_ s: Int16) -> UInt8 {
        let v = min(abs(Int(s)), 32635) + 132, sign = s < 0 ? 0x80 : 0
        var e = 7, m = 0x4000
        while v & m == 0, e > 0 { e -= 1; m >>= 1 }
        return ~UInt8(sign | (e << 4) | ((v >> (e + 3)) & 15))
    }

    /// Zählt Sekunden mit Bewegung; das Eigenrauschen des Sensors wird mitgelernt.
    struct Motion {
        private var mx = 0.0, my = 0.0, mz = 0.0, v = 0.0, noise = -1.0, n = 0
        mutating func add(_ x: Double, _ y: Double, _ z: Double) {
            if n == 0 { mx = x; my = y; mz = z }
            let dx = x - mx, dy = y - my, dz = z - mz
            mx += 0.1 * dx; my += 0.1 * dy; mz += 0.1 * dz // Schwerkraft herausrechnen
            v += dx * dx + dy * dy + dz * dz; n += 1
        }
        /// einmal je Sekunde aufrufen
        mutating func second() -> Bool {
            if n == 0 { return false }
            let sd = (v / Double(n)).squareRoot(); v = 0; n = 1
            if noise < 0 { noise = sd }
            noise += (sd < noise ? 0.1 : 0.002) * (sd - noise)
            return sd > max(0.02, noise * 2.5)
        }
    }

    /// Früher wecken? mov: Bewegungswerte (0 bis 10) der letzten Minuten, ältester zuerst, je 30 s.
    /// Ja, wenn sich die Person gerade regt, also vermutlich leicht schläft oder kurz wach ist.
    static func lightNow(_ mov: [Double]) -> Bool {
        guard mov.count >= 10 else { return false }
        return mov.suffix(4).reduce(0, +) >= 2.5 || mov.suffix(10).filter { $0 >= 0.6 }.count >= 4
    }
}
