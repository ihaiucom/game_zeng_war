# 星盘对决 · 玩法调研

| 资料 | 影响设计的观察 | 本作处理 |
| --- | --- | --- |
| [Riot 的自走棋介绍](https://teamfighttactics.leagueoflegends.com/en-gb/news/game-updates/what-is-teamfight-tactics/) | 多人争抢有限资源，轮流单挑直到最后一人 | 四席共享牌池，轮换对手，落单席迎战镜像 |
| [3DM · 基础与经济](https://ol.3dmgame.com/gl/35047.html) | 经验、利息、连续胜负和野怪改变消费节奏 | 缩短至最多 18 轮，设三档利息，保留连败补偿 |
| [3DM · 单卡与组合](https://ol.3dmgame.com/gl/35047_2.html) | 前排、后排和保护后排各有作用 | 四个阵营各有五种职业，可跨阵营补位 |
| [3DM · 转型](https://ol.3dmgame.com/gl/35047_3.html) | 前期靠低费升星，中期根据来牌改阵 | 允许候补参与合成，购买前提示能否升星，出售回池 |
| [3DM · 阵型](https://ol.3dmgame.com/gl/35047_4.html) | 站位影响谁先承伤，分散能降低群伤风险 | 近战绕阻挡，突袭开场绕后，范围控制按格生效 |
| [游民星空攻略目录](https://www.gamersky.com/z/dotaautochess/handbook/) | 羁绊、对位、掉落、运营需要分别学习 | 局内提供图鉴、对手预览、星印选择、收入明细和战报 |

用户给出的 [B 站视频](https://www.bilibili.com/video/BV1HW4366EqD/) 和 [知乎文章](https://zhuanlan.zhihu.com/p/654916670) 未能取得正文或视频内容，不据此推断规则。

单位与法术图标读取本地 War Atlas 的 units.json 和 skills.json 索引。模型、动作、材质、符文贴图和音效取自本机已有资源。棋子名称、阵营、技能归属、战斗数值和星印效果按本玩法设计。

## 画面取材

[PC Gamer 的对战画面](https://www.pcgamer.com/dota-auto-chess-the-joyful-deck-based-dota-2-game-that-artifact-isnt/)用于观察斜俯视镜头和两侧留白。默认 36° 是本作根据棋子可读性选定的角度。棋盘、地形、拱门、植被、战斗单位和立体特效都经同一套世界坐标投影。

内置 imagegen 生成了两张原创源图。下列文字是各自使用的完整提示。第一张转成[大厅与开局封面](../game/covers/chess.webp)，第二张保存为[地表素材](../game/assets/chessfield.webp)。渲染时只采样中央平面石板，外围建筑、火盆、水晶等实际使用资源库的 3D 模型。

### 封面

> Wide landscape 16:9 premium hand-painted high fantasy strategy game key art. An ancient circular gold astrolabe hovers over a giant floating dark stone checkerboard terrace on a mountain peak in a deep teal starlit sky. Focus on the right 60 percent: two small but very distinct armies of exquisite living chess miniatures on round gold plinths face off on the luminous gridded stone board. Foreground right a large dynamic cobalt-armored knight miniature with white windblown cape, winged sun helmet and golden shield, back to camera, facing a fierce horned crimson-armored molten rock golem miniature holding an axe. An archer and a mage in the middle distance. Sapphire blue energy and flying warm sparks burst at the collision near upper right center. Sweeping cinematic vista, moonlit alpine spires, layered mist, rich blue shadows with amber accents. Keep the left third quieter dark indigo mist with subtle silhouettes for an overlay. Elegant tactile painterly brushwork, dramatic rim light, high contrast, clear silhouettes. Original characters. Full bleed. No text, no typography, no UI, no borders, no watermark.

### 石板纹理

> Asset for the environment art of an ultra-premium modern fantasy real-time strategy game. A single seamless, full-bleed landscape 3:2 gameplay environment render, eye high above, symmetrical ORTHOGRAPHIC straight-on bird's-eye view at 68 degrees elevation. A huge square ancient tournament chess arena in a lush enchanted woodland sanctuary suspended over turquoise water. Centered in the image, a perfectly regular EMPTY SQUARE CHESS BOARD with precisely EIGHT rows by EIGHT columns of subtly alternating desaturated moss-green and cool slate-teal worn stone slabs. Top and bottom edges horizontal, left and right edges perfectly vertical and parallel, NO rotation, NO vanishing point. The board fills the CENTRAL 56 percent of the image WIDTH and the central 73 percent height. Keep every tile clearly countable. Large worn stone slabs, understated chiselled edges, hairline cracks and tiny chips. No grass between central slabs, no obstructions in the board. A faint slender brass celestial compass inlay across the center four tiles. Thin luminous antique-gold inlaid rim at the board perimeter. Around the board: extremely detailed high fantasy ruins with intricate sculpted ivory stone arches, gold filigree trims, lush tufts of moss, atmospheric dark green pines, overgrown vines, tiny bright wildflowers, luminous blue crystals and waterfalls plunging into azure pools. Two lit golden fire braziers on each side of the board OUTSIDE the tiles and two tall embroidered deep indigo banners hanging from flanking spires. Adventure and magic. Sublime late afternoon slanting sunlight breaking through high misty forest, delicate dappled golden sunlight and shadows across the stone, rich contrast, subtle atmospheric shafts, cinematic PBR, exquisitely crafted 3D stylized realism with hand-painted textures, premium current generation strategy game aesthetic. Distinct large shapes with small details, tactile, vibrant but balanced. The empty board is the focal point, clear high midtone values on the board, darker surroundings. No units, no people, no chess pieces, no characters or creatures, no logos, no borders, no letters or writing, no UI, no grids outside the actual board, no text anywhere.
