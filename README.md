# kairo（回路） v0.8.0（開発版）

Shiki で電子回路の節点電圧と枝電流を計算するライブラリです。抵抗、コンデンサ、コイル、ダイオード、MOSFET、BJT、独立源、従属源、式で定義する電源を組み合わせて、直流動作点、正弦波定常応答、過渡応答を求められます。Shiki 0.14.3 の標準ライブラリだけで動作します。

[日本語ガイド・RC 回路デモ](https://ks250206.github.io/kairo/) · [ライブラリとして使う](https://ks250206.github.io/kairo/#start) · [API 一覧](https://ks250206.github.io/kairo/#api) · [MIT ライセンス](LICENSE)

## v0.8 開発版の変更点

安定版は [v0.7.0](https://github.com/ks250206/kairo/releases/tag/v0.7.0) です。以下は main と GitHub Pages で試せます。

- Newton 反復の減衰と電源の増分調整、直流経路・並列電源・収束しない素子の診断。
- MOS Level 3 の [速度飽和](circuits/advanced/velocity.cir) と [弱反転の近似](circuits/advanced/subthreshold.cir)。Shiki では `mos_transport(part, critical_voltage, nfactor)` を使います。
- [降伏と直列抵抗](circuits/advanced/zener.cir) の BV・IBV・RS、[逆回復](circuits/advanced/recovery.cir) の TT。Shiki では `breakdown(part, bv, ibv)` と `diode_storage` を組み合わせます。
- [コンデンサの ESR・ESL](circuits/advanced/decoupling.cir) と [コイルの巻線抵抗・磁気飽和](circuits/advanced/choke.cir)。`saturating_inductor(a, b, l0, isat, lmin)` は磁束鎖交数を tanh で近似します。K 結合は線形コイルのみです。
- Studio の外部端子の追加・削除、パラメータ付き階層、インスタンスごとの内部プローブ。複数選択、コピーと貼り付け、配線分岐、拡大・移動。カーソル A・B で区間拡大、差分、実効値、推定周波数を表示。
- [Windows x64、macOS ARM64、Linux ARM64 / x86-64 の開発版 CLI](https://ks250206.github.io/kairo/spice.html#native)。Windows は .NET Framework 4.x と標準 Shiki エンジンを使用します。

## Studio と解析機能

**[kairo Studio をブラウザで開く](https://ks250206.github.io/kairo/studio.html)** · [操作ガイドと解析リファレンス](https://ks250206.github.io/kairo/reference.html)

Studio は Shiki ライブラリを JavaScript にコンパイルし、ブラウザ内の Worker で実行します。MOSFET・BJT・オペアンプも配置できます。「階層型 RC フィルタ」の例では、2 つの X 部品が共有するサブ回路を「内部を編集」から変更できます。端子をプローブで選択し、波形の重ね表示、XY 表示、交流のボード線図で解析できます。回路図は JSON、ネットリストは SPICE、解析結果は CSV で保存できます。

| 機能 | Shiki ライブラリ・標準 CLI | オプション |
| --- | --- | --- |
| 温度・初期状態 | `.temp`、抵抗 TC、半導体の簡易温度補正、`.ic`、`.nodeset`、C/L の IC | ngspice の各デバイスモデル |
| 条件の変更 | `.step param`、温度リスト、再現可能な一様分布の `.mc` | Python 3.10+ で `--jobs` 並列実行 |
| 解析 | `.noise`、`.tf`、`.sens`、`.fft`、`.four`、THD、線形集中定数回路の `.pz` | ngspice の極・零点解析 |
| 素子 | K 結合コイル、MOS Level 1、長チャネル Level 2/3、Gummel–Poon BJT の主要パラメータ、SW・CSW、無損失伝送線路 T | ngspice の BSIM4 など |
| モデルの再利用 | `.func`、`.lib file section`、`.include`、サブ回路 | ngspice 互換の外部モデル |
| 過渡 | BE、Gear 2、台形則、auto、PWL・EXP・SFFM・AM | [クロック付き FF と RC 負荷](circuits/advanced/mixed.cir) |
| 出力 | CSV、JSON、ASCII RAW、SVG | Python 3.10+ で KiCad XML 変換 |

```sh
./kairo circuits/tolerance.cir
./kairo circuits/noise.cir
./kairo circuits/harmonics.cir
./kairo circuits/advanced/transformer.cir
./kairo circuits/thermal.cir

./kairo circuits/advanced/transport.cir
./kairo circuits/advanced/rolloff.cir
./kairo circuits/advanced/switches.cir
./kairo circuits/advanced/line.cir
./kairo circuits/advanced/mixed.cir
./kairo --format json circuits/advanced/leadlag.cir
./kairo --format svg --trace 'V(out)_mag' circuits/filter.cir > bode.svg
./kairo --format raw circuits/filter.cir > filter.raw

# 並列実行と KiCad 変換には Python 3.10 以降を使用
./kairo --jobs 4 --format json circuits/monte.cir > samples.json
./kairo --kicad circuits/divider.xml | ./kairo -

# BSIM4 を含む例には Python 3.10 以降と ngspice が必要
./kairo --engine ngspice circuits/advanced/models.cir
```

標準の実行では外部シミュレータは起動しません。`--engine ngspice` は信頼できるローカル回路専用です。Shiki がファイルと掃引を展開し、ngspice が独自のモデル・時間刻みで解析します。出力の列名や点数も異なります。暗号化されたモデルやメーカー独自の拡張構文への対応は保証しません。例題は検証用のモデルです。

標準 CLI と Studio は解析内容を `run_netlist(text, rtol, wave)` に渡します。ファイルの展開には CLI から `expand_includes` を先に呼びます。Studio には単一の自己完結したネットリストを入力してください。ローカルで試す場合は `sh web/build.sh`、`python3 -m http.server 8000 -d docs` の順に実行し、`http://localhost:8000/studio.html` を開きます。

### v0.6 からの移行

スイッチのヒステリシスを保持するため、`State` に `latched: Array[Bool]` が加わりました。`zero` や `dc` で初期化するコードはそのまま使えます。初期状態を構造体リテラルで直接作る場合は `latched: []` を追加し、次のステップには返された状態をそのまま渡してください。

## Linux x86-64 向けネイティブ CLI

[GitHub Releases](https://github.com/ks250206/kairo/releases/tag/v0.7.0) から .tar.gz と .sha256 をダウンロードしてください。アーカイブには AOT コンパイルした解析エンジン、シェル起動スクリプト、回路例が含まれます。標準の解析には Shiki のインストールは不要です。

```sh
sha256sum -c kairo-0.7.0-linux-x86_64.tar.gz.sha256
tar -xzf kairo-0.7.0-linux-x86_64.tar.gz
cd kairo-0.7.0-linux-x86_64
./kairo circuits/advanced/transport.cir
```

Shiki 0.14.3 の [Cli.stdin の制約](https://github.com/ks250206/shiki-lang/issues/1214) に対応するため、ネイティブ版で標準入力を使うときだけ、現在のディレクトリに一時ファイルを作って終了時に削除します。書き込めない場所では回路ファイルを指定してください。`.include` はどちらも入力ディレクトリ以下に限定されます。

## ソースから試してみる

[Shiki 0.14.3](https://github.com/ks250206/shiki-lang/releases/tag/v0.14.3) の CLI を PATH に置きます。Linux x86_64 では展開後に必要に応じて `chmod +x shiki` を実行してください。

```sh
git clone https://github.com/ks250206/kairo
cd kairo
shiki --frontend stage0 test --timeout-ms 180000
# Linux 向けの配布アーカイブを target/ に作る場合
sh cli/build-native.sh
(cd examples/divider && shiki --frontend stage0 run)
(cd examples/charge && shiki --frontend stage0 run > charge.csv)
(cd examples/filter && shiki --frontend stage0 run > filter.csv)
```

| 例題 | 計算 | 確認できる値 |
| --- | --- | --- |
| [divider](examples/divider/src/main.shiki) | 5 V を 1 kΩ と 2 kΩ で分圧 | 出力 3.333 V、電流 1.667 mA |
| [charge](examples/charge/src/main.shiki) | 1 kΩ、1 µF の充電を 50 µs 刻みで計算 | 1 ms 後に 3.116 V |
| [filter](examples/filter/src/main.shiki) | RC ローパスの周波数応答 | 約 159.15 Hz で振幅比 0.707、位相 −45° |

## SPICE ネットリストと CLI

Shiki 0.14.3 と POSIX シェルがあれば、リポジトリのルートから実行できます。ファイルの内容を標準入力に渡し、回路の解析と CSV 生成を Shiki で行います。

```sh
./kairo circuits/divider.cir
./kairo circuits/diode.cir > sweep.csv
./kairo circuits/filter.cir > filter.csv
./kairo --rtol 1e-5 circuits/rectifier.cir > rectifier.csv
cat circuits/rectifier.cir | ./kairo - > result.csv
./kairo circuits/gear.cir
./kairo --wave circuits/gear.cir > wave.csv
./kairo circuits/measure.cir
```

### 平滑コンデンサ付き半波整流回路

```spice
* 50 Hz half-wave rectifier
Vin in 0 SIN(0 5 50)
Rs in anode 47
D1 anode out silicon
.model silicon D(IS=1e-14 N=1)
C1 out 0 10u
RL out 0 1k
.tran 100u 40m
.end
```

入力は振幅 5 V、周波数 50 Hz。節点名を小文字に正規化し、接地以外の節点電圧と全部品の電流を SI 単位で出力します。交流の列には実部、虚部、振幅、位相角（度）を出します。入力エラーは標準エラー出力に表示し、終了コードは非ゼロです。

| 対応する SPICE 構文 | 意味 |
| --- | --- |
| `S1 a b ctl 0 vs [ON|OFF]` | 電圧制御スイッチ。`.model vs SW(RON=1 ROFF=1G VT=2.5 VH=0.5)` |
| `W1 a b Vprobe cs [ON|OFF]` | 電圧源の電流で制御。`.model cs CSW(RON=1 ROFF=1G IT=2.5m IH=0.5m)` |
| `T1 in 0 out 0 Z0=50 TD=5n` | 無損失伝送線路。Z0 は特性インピーダンス（Ω）、TD は片道遅延（秒） |
| `.pz in 0 out 0 vol pz` | 有限の極・零点。入力は VOL または CUR、出力対象は POL・ZER・PZ。線形集中定数回路、未知数 255 以下 |
| `.op` | 直流動作点。解析指定を省略した場合の既定値 |
| `.dc V1 -1 5 0.1` | 電圧源または電流源を一定刻みで掃引。降順では負の刻みを指定 |
| `.ac DEC 10 10 10k` | DEC は 10 倍、OCT は 2 倍あたりの点数、LIN は総点数。AC 振幅の指定がない電源の交流成分は 0 |
| `.tran 100u 40m [UIC]` | 出力間隔と終了時刻。初期状態は直流動作点、UIC 指定時は指定した初期値（既定はゼロ）。内部刻みは自動調整 |
| `V1 a b DC 2 AC 1 90` | 直流値と交流振幅・位相（度）。電流源 I も同じ構文。単独の直流値なら DC は省略可 |
| `SIN(offset amplitude hz)` | 正弦波。DC を省略すると初期値は offset |
| `PULSE(low high delay rise fall width period)` | 繰り返しパルス。立ち上がり・立ち下がりは正。DC を省略すると初期値は low |
| `D1 a b model` | アノード a、カソード b。`.model model D(IS=1e-14 N=1)` の 2 パラメータに対応 |

- 1 ファイルに解析は 1 つ。先頭行も回路として読みます。自由形式のタイトル行を読み飛ばす場合は `./kairo --title file.cir` を使ってください。コメント行 `*`、行末の `;` と `$`、継続行 `+`、`.title`、`.end` に対応します。
- 部品・節点・モデル名の大文字小文字は区別しません。接地は 0 または GND。倍率は T、G、MEG、K、M、U、N、P、F。**M はミリ、MEG はメガ**です。単位文字列を付けずに 1k、10u のように記述します。
- SPICE のサブセットです。制御ブロック、.print、.plot は未対応です。

[スイッチ・伝送線路・極と零点の使い方](https://ks250206.github.io/kairo/reference.html#dynamic) では、整合終端の電圧が 5 ns 遅れて立ち上がる例を試せます。

### 外部回路・式・従属源・自動測定

[遅延を測る日本語ガイド](https://ks250206.github.io/kairo/analysis.html) · [回路例](circuits/gear.cir) · [フィルタ定義](circuits/lib/Stage.inc)

- `.include "lib/Stage.inc"` または `.inc` は、記述したファイルを基準に相対パスで読み込みます。CLI では入力ファイルのディレクトリ以下に限定します。標準入力の場合は作業ディレクトリが基準です。再帰は禁止、入れ子は 24 段までです。
- `.param r=1k tau=1m` のように使用前に定義し、`C1 out 0 {tau / r}` のように参照します。サブ回路の既定値、呼び出しごとの上書き、内部のローカル変数にも式を使えます。四則演算、べき乗（^、**）、pi、abs、sqrt、ln、log、log10、sin、cos、tanh、exp、min、max、pow を使えます。
- [従属源の例](circuits/controlled.cir) では E（電圧制御電圧源）、G（電圧制御電流源）、F（電流制御電流源）、H（電流制御電圧源）を比較できます。F と H の制御電流には直列に挿入した 0 V 電源を使えます。
- B 電源は `B1 out 0 V={2*tanh(V(in))}` または `B2 out 0 I={1m*V(a,b)}` の形式です。電圧、電圧源の電流 I(V1)、時刻 time（秒）を参照できます。直流と過渡では式の導関数を Newton 法に使い、交流では動作点で線形化します。
- `.measure`（短縮形 `.meas`）指定時は `measurement,value` 形式の CSV を出力します。波形が必要な場合は `--wave` を付けます。測定値は出力点から計算し、交差時刻や区間境界は線形補間します。短いパルスを測るときは出力間隔も小さくしてください。

```spice
* circuits/gear.cir の過渡解析で使う測定例
.meas tran delay trig v(in) val=0.5 rise=1 targ v(out) val=0.5 rise=1
.meas tran peak max v(out)
.meas tran avg_power avg par('-v(in)*i(vin)') from=0 to=5m
```

この例の遅延は約 693.15 µs、電源の平均供給電力は約 198.25 µW です。[交流解析の例](circuits/measure.cir) は入力振幅 1 V で `.meas ac gain_db find vdb(out) at=1k` を使い、約 −3.0103 dB を得ます。測定用の vp はラジアン、波形 CSV の位相は度です。

### トランジスタとサブ回路

[日本語ガイド・CMOS の伝達特性](https://ks250206.github.io/kairo/devices.html)

| 例題 | 解析内容 |
| --- | --- |
| [mosfet.cir](circuits/mosfet.cir) | NMOS のゲート電圧を掃引し、負荷抵抗で決まる出力を計算 |
| [cmos.cir](circuits/cmos.cir) | NMOS と PMOS のインバータを 2 段接続。サブ回路の入れ子とローカルモデル |
| [bjt.cir](circuits/bjt.cir) | NPN エミッタ接地増幅器の交流利得と位相 |
| [pnp.cir](circuits/pnp.cir) | PNP の直流スイッチ特性 |
| [switch.cir](circuits/switch.cir) | パルスで駆動した NPN と容量性負荷の過渡応答 |
| [dividers.cir](circuits/dividers.cir) | 同じ分圧回路を異なる抵抗値で再利用 |

```sh
./kairo circuits/cmos.cir > cmos.csv
./kairo circuits/bjt.cir > gain.csv
./kairo circuits/switch.cir > switch.csv
```

- MOSFET は `M1 drain gate source bulk nch W=10u L=1u` の 4 端子です。NMOS・PMOS の Level 1 で VTO、KP、LAMBDA、GAMMA、PHI を指定できます。Shiki の `mosfet(d,g,s,bulk,pmos,vto,beta,lambda,gamma,phi)` には beta = KP × W/L を渡します。PMOS のしきい値は通常負です。
- [Level 2/3 の例](circuits/advanced/transport.cir) では Level 2 でチャネルに沿った空乏電荷を積分し、Level 3 で THETA による移動度低下を計算します。`mos_level(part, level, theta)` で選択できます。LD、RD、RS はネットリストから指定できます。Level 2 は LAMBDA × |Vds| が 1 未満の範囲を使います。Level 3 の LAMBDA、短チャネル補正は対象外です。VMAX は m/s、U0 は cm²/(V·s) です。NFACTOR は kairo 独自の弱反転近似です。
- BJT は `Q1 collector base emitter np` の 3 端子です。NPN・PNP の Ebers–Moll モデルに IS、BF、BR、VAF を指定できます。Shiki では `bjt(c,b,e,pnp,saturation,bf,br,vaf)` を呼びます。VAF が 0 ならアーリー効果は無効です。
- Gummel–Poon の高注入効果 IKF・IKR、逆アーリー電圧 VAR、放射係数 NF・NR、再結合電流 ISE・ISC と NE・NC に対応します。`gummel_poon(part, ikf, ikr, var, nf, nr, ise, ne, isc, nc)` は `bjt_storage` の前に呼びます。[高注入時の交流応答](circuits/advanced/rolloff.cir) では TF による順方向拡散電荷にもベース電荷の補正を適用します。RB・RC・RE はネットリスト内で固定抵抗に展開します。可変ベース抵抗やバイアス依存の走行時間は含みません。
- `.subckt 名前 端子... params: r=1k` から `.ends` までを定義し、`X1 節点... 名前 r=2k` で呼び出します。内部の `{r}` は指定値に置換されます。内部節点、素子、ローカルモデルはインスタンスごとに独立します。定義はトップレベルに置きます。呼び出しは最大 24 階層、展開時の文と呼び出しは合計 4096 件までです。

### 半導体内部の電荷とスイッチング

[波形を比較する日本語ガイド](https://ks250206.github.io/kairo/charge.html)

| 回路ファイル | 調べられること |
| --- | --- |
| [body.cir](circuits/body.cir) | ゲートをオフにした NMOS のボディダイオード電流 |
| [parasitics.cir](circuits/parasitics.cir) | ゲートの重なり容量、バルク接合容量と交流利得 |
| [bandwidth.cir](circuits/bandwidth.cir) | 外付け容量を使わない NPN 増幅器の周波数応答 |
| [storage.cir](circuits/storage.cir) | 飽和した NPN のベース駆動を切った後の出力電圧 |

```sh
./kairo circuits/body.cir > body.csv
./kairo circuits/parasitics.cir > parasitics.csv
./kairo --rtol 1e-5 circuits/storage.cir > storage.csv
```

- MOSFET にはバルクと D、S の間の PN 接合が入ります。IS の既定値は 1e-14 A です。端子が同一節点なら接合を省きます。ゲートの重なり容量は CGSO・CGDO に幅 W、CGBO に長さ L を掛けた値です。接合容量は CBD・CBS または CJ × AD・AS、側壁は CJSW × PD・PS で指定します。電圧依存性は PB、MJ、MJSW、FC で指定します。
- BJT の TF と TR は順方向・逆方向の走行時間（秒）です。BE、BC の拡散電荷に加えて CJE・CJC、VJE・VJC、MJE・MJC、FC で空乏層容量を設定できます。単体ダイオードは TT、CJO、VJ、M、FC に対応します。容量と走行時間は既定で 0 です。
- Shiki では `mos_parasitics`、`mos_sidewalls`、`bjt_storage`、`diode_storage` に既存の部品と数値を渡します。容量はすべて F 単位です。内部の電荷は過渡解析では時間差分、交流解析では直流動作点での微分容量として扱います。端子電流には変位電流も含まれます。
- Shiki の半導体モデルの基準温度は 27 °C です。MOS の反転層電荷の分配、ボディダイオードの逆回復・降伏、BJT の電流依存の走行時間は含みません。

## 自分のプロジェクトで使う

Shiki 0.14.3 と Git を用意し、安定版を追加します。既存のプロジェクトでは最後のコマンドだけ実行してください。

```sh
shiki new circuit_demo
cd circuit_demo
shiki add kairo --git https://github.com/ks250206/kairo.git --tag v0.7.0
```

ローカルの開発版を使う場合は、上の `shiki add` の代わりに、隣のディレクトリに kairo を clone して `shiki.toml` に次の設定を追加します。

```toml
[dependencies]
kairo = { path = "../kairo" }
```

`src/main.shiki` を次の内容にして `shiki --frontend stage0 run` を実行します。[ガイド](https://ks250206.github.io/kairo/#start)にはエラー処理、負荷抵抗の変更、SPICE 文字列の解析例もあります。

```shiki
import kairo as k

fn main() -> Result[Unit, String] effects { Console } {
  let parts = [k.voltage(1, 0, 5.0), k.resistor(1, 2, 1000.0), k.resistor(2, 0, 2000.0)]
  let s = k.dc(parts)?
  println(s.v[2]) // 節点 2 の電圧（V）
  println(s.i[1]) // 先頭の抵抗を 1 → 2 に流れる電流（A）
  Ok(())
}
```

節点は接地 0 から連番で指定します。枝電流は部品配列の 0 始まりの添字で参照し、2 端子素子は第 1 端子から第 2 端子へ流れる向きが正です。MOSFET はドレイン、BJT はコレクタへ流れ込む電流を返します。部品値は SI 単位（Ω、F、H、V、A）で渡します。

- `dc(parts)` はコンデンサを開放、コイルを短絡として扱います。
- `ac(parts, hz)` は線形回路で電源値を実数フェーザとして、電圧と電流の実部 `re` と虚部 `im` を返します。
- 非線形素子を含む交流解析には `small_signal(parts, bias, imaginary, hz)` を使います。bias は直流動作点、parts の電源値は交流の実部、imaginary は部品順の虚部です。
- `step(parts, previous, seconds)` は後退オイラー法で 1 ステップ進めます。初期状態には `zero(parts)` または切り替え前の `dc` の結果を使えます。配線と部品の順番を保ち、各ステップの終端での電源値を渡してください。
- `vcvs(a,b,pos,neg,gain)`、`vccs(a,b,pos,neg,siemens)`、`cccs(a,b,sensor,gain)`、`ccvs(a,b,sensor,ohms)` がそれぞれ E、G、F、H に対応します。sensor は部品配列内の制御用電圧源の添字（0 始まり）です。B 電源には `behavioral(a,b,volts,text,nodes,names)` を使います。volts は電圧源なら true、nodes は接地からの節点名、names は部品順の名前です。
- `gear_step(parts, previous, older, last_dt, dt)` は直前とその一つ前の状態を使って 2 次 Gear 法で進めます。適応刻みには `integrate(parts, drives, initial, interval, stop, rtol, true)` を使います。
- 外部ファイルを使う場合は `await expand_includes(text)`（Async、FileSystem 効果）で展開してから `parse_netlist` に渡します。`simulate(deck, rtol)` は測定指定があれば測定結果を、`waveform(deck, rtol)` は常に波形を返します。

## 計算方法と制約

[ソルバー](src/solver.shiki) はキルヒホッフの電流則と各部品の電圧・電流関係から連立一次方程式を組みます。接地以外の節点数、部品数、BJT 数の合計を N とすると、方程式の数は直流・過渡で N、交流で 2N です。64 未満は密行列の `std.linalg.solve`、64 以上は非ゼロ要素を集めて `std.sparse.solve` の疎行列 LU 分解で解きます。

節点番号順に隣り合う RC ラダーでは、接地以外の節点数と部品数の合計が 64 以上になると、直流動作点と過渡ステップに三重対角行列の消去法を使います。接地基準の電圧源と独立電流源を使えます。一般の配線や他の素子を含む場合は従来のソルバーに戻ります。

非線形の直流解が直接求まらない場合は、独立源を段階的に増やし、仮に追加した接地コンダクタンスを段階的に 0 に戻します。元の回路で収束した場合だけ結果を返します。[初期勾配が 0 の例](circuits/continuation.cir) では出力が 1 V になります。

ダイオードは既定で 27 °C の Shockley 式を Newton 法で解き、交流解析では直流動作点で線形化します。逆方向の降伏は BV と IBV、直列抵抗は RS で指定します。極端な部品値の組み合わせでは精度が落ちることがあります。

線形の直流掃引が 3 点以上なら、疎行列 LU 分解を 1 回行い、切片と単位応答から各点を計算します。`prepare_sweep(parts, index)` と `sweep_at(plan, amplitude)` で同じ処理を利用できます。

解析関数は `Result` を返します。エラーが出たら接地、節点の欠番、理想電圧源の並列接続、直流でコンデンサにより孤立する節点を確認してください。[テスト](src/solver_test.shiki) には電力収支、直列 RLC 共振、充放電、特異な回路などの例があります。

## 自動刻みと精度検証

過渡解析の `.options method=` には be（既定の後退オイラー法）、gear（可変刻み 2 次 Gear 法）、trap（台形則）、auto（非線形なら Gear、それ以外は台形則）を選べます。半導体の電荷を有効にした場合、trap は使えません。Gear 法も開始時やパルスの折れ点直後は後退オイラー法を使います。反復が失敗した場合は刻みを 1/4 に縮めて最大 10 回再試行します。

[過渡解析](src/transient.shiki) は 1 ステップと 2 半ステップの差から、コンデンサ電圧、コイル電流、素子内部の電荷の局所誤差を推定します。相対許容値は既定で 0.001、電圧・電流の絶対許容値は 1 µV と 1 nA です。内部電荷には 1e-18 C と微分容量 × 1 µV の和を使います。許容値は最終結果の誤差上限を保証するものではありません。全出力をメモリに保持し、過渡解析は棄却を含む 20 万回の試行で停止します。

[半波整流回路](circuits/rectifier.cir) を ngspice 44.2 と比較しました。0〜40 ms の 401 点で V(out) の最大絶対差は既定で 5.82 mV、相対許容値 1e-5 で 1.44 mV でした。[波形と比較条件](https://ks250206.github.io/kairo/spice.html)

```sh
sh tests/cli.sh
# 次の比較だけ Python 3 と ngspice を使用
python3 tests/compare_ngspice.py
python3 tests/compare_devices.py
python3 tests/compare_charge.py
python3 tests/compare_analysis.py
python3 tests/release.py
python3 tests/dynamic.py
# ブラウザ用ビルドの動作確認には Node.js を使用
sh web/build.sh
node tests/web.mjs
# 画面操作の確認には Python の Playwright と Chromium を使用
python3 tests/studio.py
```
