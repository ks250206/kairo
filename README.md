# kairo（回路）

Shiki で小規模な線形回路の節点電圧と枝電流を計算するライブラリです。抵抗、コンデンサ、コイル、独立電圧源・電流源を組み合わせて、直流動作点、正弦波定常応答、過渡応答を求められます。Shiki 0.14.3 の標準ライブラリだけで動作します。

[日本語ガイド・RC 回路デモ](https://ks250206.github.io/kairo/) · [API 一覧](https://ks250206.github.io/kairo/#api) · [MIT ライセンス](LICENSE)

## 試してみる

[Shiki 0.14.3](https://github.com/ks250206/shiki-lang/releases/tag/v0.14.3) の CLI を PATH に置きます。Linux x86_64 では展開後に必要に応じて `chmod +x shiki` を実行してください。

```sh
git clone https://github.com/ks250206/kairo
cd kairo
shiki --frontend stage0 test
(cd examples/divider && shiki --frontend stage0 run)
(cd examples/charge && shiki --frontend stage0 run > charge.csv)
(cd examples/filter && shiki --frontend stage0 run > filter.csv)
```

| 例題 | 計算 | 確認できる値 |
| --- | --- | --- |
| [divider](examples/divider/src/main.shiki) | 5 V を 1 kΩ と 2 kΩ で分圧 | 出力 3.333 V、電流 1.667 mA |
| [charge](examples/charge/src/main.shiki) | 1 kΩ、1 µF の充電を 50 µs 刻みで計算 | 1 ms 後に 3.116 V |
| [filter](examples/filter/src/main.shiki) | RC ローパスの周波数応答 | 約 159.15 Hz で振幅比 0.707、位相 −45° |

## 自分のプロジェクトで使う

プロジェクトと同じ親ディレクトリに kairo を clone し、プロジェクトの `shiki.toml` に依存関係を追加します。

```toml
[dependencies]
kairo = { path = "../kairo" }
```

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

節点は接地 0 から連番で指定します。枝電流は部品配列の 0 始まりの添字で参照し、第 1 端子から第 2 端子へ流れる向きが正です。部品値は SI 単位（Ω、F、H、V、A）で渡します。

- `dc(parts)` はコンデンサを開放、コイルを短絡として扱います。
- `ac(parts, hz)` は電源値を実数フェーザとして、電圧と電流の実部 `re` と虚部 `im` を返します。
- `step(parts, previous, seconds)` は後退オイラー法で 1 ステップ進めます。初期状態には `zero(parts)` または切り替え前の `dc` の結果を使えます。配線と部品の順番を保ち、各ステップの終端での電源値を渡してください。

## 計算方法と制約

[ソルバー](src/solver.shiki) はキルヒホッフの電流則と各部品の電圧・電流関係から連立一次方程式を組み、標準の `std.linalg.solve` で解きます。接地以外の節点数と部品数の和を N とすると、密行列のサイズは直流・過渡で N × N、交流で 2N × 2N です。大規模回路、非線形素子、適応時間刻みには対応していません。極端な部品値の組み合わせでは精度が落ちることがあります。

解析関数は `Result` を返します。エラーが出たら接地、節点の欠番、理想電圧源の並列接続、直流でコンデンサにより孤立する節点を確認してください。[テスト](src/solver_test.shiki) には電力収支、直列 RLC 共振、充放電、特異な回路などの例があります。
