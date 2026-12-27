# 魔兽资源库 · War Atlas

本地 Node.js 转换工具与中文 Web 查看器。模型、贴图、SLK、文本和地图均读取本机文件，服务只监听本机回环地址。原始游戏资源和生成的资源库不进入 Git。

## 启动

使用 Node.js 22.12 或更新版本。资源站的代码、依赖和转换结果都在 `war3-resource-library` 子目录，可与游戏项目并列维护。

在仓库根目录 `game_zeng_war` 打开 PowerShell。已有依赖时，直接运行 `npm --prefix .\war3-resource-library start` 即可。首次安装时执行以下命令。

```powershell
Set-Location .\war3-resource-library
npm ci
npm start
```

下文所有命令都在 `war3-resource-library` 目录中运行。

打开 [本地资源库](http://127.0.0.1:4173/)。首次缺少索引时自动执行全量转换，看到终端打印网址后即可访问。后续启动直接读取已有索引。按 Ctrl+C 停止服务。修改网页后运行 `npm run build` 并刷新，修改服务端后重新启动。

当前机器可以直接用默认目录。要更换数据源，请在同一个 PowerShell 窗口设置下列变量，再重新转换。不同版本建议使用独立输出目录。

```powershell
$env:WAR3_ROOT = 'E:\zengfeng\githubs\zeng.mdx\zeng.mdx_war_res\war3.w3mod'
$env:WAR3_MAPS = 'E:\zengfeng\githubs\ZengWar\GameWar3Map'
$env:WAR3_OUTPUT = '.\library'
$env:PORT = '4173'
npm run convert
npm start
```

资源根目录应为已解包的目录，包含 `units`、`_locales/zhcn.w3mod`，可选 `_hd.w3mod`。地图目录递归读取 W3X 和 W3M。当前实现针对这套简体中文数据。它不直接解包 CASC 或 ZIP。

## 查看和导出

- [大法师](http://127.0.0.1:4173/#units/Hamg) 可调整英雄等级，查看生命、魔法、护甲、攻击及成长。英雄可学技能和默认技能分列。点击图标可进入技能详情并返回所属单位。
- [暴风雪](http://127.0.0.1:4173/#skills/AHbz) 按等级读取波数、碎片、范围和伤害上限。展开「每波伤害分摊」可调整目标数量。[风暴之锤](http://127.0.0.1:4173/#skills/AHtb) 可查看投射物和目标附着效果。[召唤水元素](http://127.0.0.1:4173/#skills/AHwe) 随等级切换关联单位。
- [闪电链](http://127.0.0.1:4173/#skills/AOcl) 逐个跳向目标，[叉状闪电](http://127.0.0.1:4173/#skills/ANfl) 同时命中。切换技能等级后，「演示目标」默认使用本级上限，场景最多展示 8 个目标。设为 1 可查看首段连线。[法力虹吸](http://127.0.0.1:4173/#skills/AHdr) 演示对敌人吸取法力的情形。技能页的「特效资源」可打开连线贴图和单个模型，备用模型不在当前演示中播放。
- 模型预览可切换经典和高清版本、选择动作、拖动进度、暂停、循环、变速、设置队伍颜色。左键旋转、滚轮缩放、右键上下拖动调整高度，双击重置。浏览器需要支持 WebGL 浮点纹理与实例化绘制。
- 输入中文、英文、四字符 ID 或文件路径搜索。桌面端按 `/` 定位搜索框。收藏保存在当前浏览器。小屏进入列表抽屉搜索和筛选。
- 「导出资源」支持单条 JSON、兼容 MDX、MDL、包含骨骼关键帧与网格的 JSON，以及含直接引用贴图的 ZIP。ZIP 内重写可解析的贴图路径并保留缺失清单。可替换纹理、音频和嵌套模型等运行时依赖不随包递归收集。
- 地图可切换原始小地图、地形高度、寻路图层并分别导出 PNG。地图 JSON 还保留地形顶点、坐标偏移、寻路位标记、装饰物、单位与出生点。地图页没有执行触发器或模拟整局游戏。
- [战斗机制](http://127.0.0.1:4173/#mechanics) 支持攻击类型、护甲类型、正负护甲和英雄逐级成长计算。伤害计算只包含选定倍率与护甲公式。

## 转换命令

| 命令 | 生成内容 |
| --- | --- |
| `npm run convert` | 全量表格、模型、贴图索引、地图、引用检查与图标 |
| `npm run convert -- data` | units.json、skills.json、mechanics.json |
| `npm run convert -- models` | models.json、models/ 下的兼容 MDX 和同名元数据、textures.json |
| `npm run convert -- textures` | 扫描 DDS 和 BLP 的尺寸与格式 |
| `npm run convert -- png` | 逐个生成所有 PNG，复用缓存。高清资源较大，需预留磁盘空间和处理时间 |
| `npm run convert -- maps` | maps.json、maps/ 下的每图 JSON 与可用图层 |
| `npm run convert -- audit` | 读取现有索引检查引用、缓存图标并生成 coverage.json |
| `npm test` | 运行单元测试和本地数据回归测试。缺少源文件或索引时跳过对应集成测试 |

右上角「转换工具」可触发相同任务并下载整表。单次只运行一个网页任务。用命令行更新数据后需重启服务以刷新内存索引。单项重建后可再次运行 audit 更新检查报告。浏览时按需把原图与缩略图缓存到 `library/png` 和 `library/thumbs`。批量错误记录在 `model-errors.json`、`map-errors.json` 和 `png-errors.json`。

## 本地数据核对

当前数据集含 864 个单位、825 个技能、1,062 条技能等级记录、7,945 个 MDX 文件、31,184 段动画、24,614 张贴图、5 张地图。模型文件计数包含高清、经典、头像与地区变体。925 个特效模型按技能引用、abilities 和 objects/spawnmodels 目录收录，已计入模型总数。

511 个技能配置了独立模型特效，合计 325 条不同的引用路径。440 个技能能依据关联单位、技能动作、特效或召唤信息生成多对象预览。这两个集合有重叠。演示使用经典资源，站位、部分时序和替代目标用于观察视觉效果。没有可组合场景时显示单项资源或技能资料。高清模型内的外部 PopcornFX / PKB 特效无法由当前渲染器播放。着色、镜头和粒子表现仍可能与游戏客户端有差异。

25 个技能的 40 条等级记录使用闪电连线，包括状态效果 Bmfl 提供的法力闪耀。转换时从 `splats/lightningdata.slk` 读取贴图、颜色、宽度、线段长度、扰动和滚动参数。运行 `npm run convert -- audit` 后，缺失的连线资源会出现在 `coverage.json` 的 `issues.lightning`。旧版索引首次启动会重新生成基础数据。

在 1.27 客户端用 10 级英雄测试三级技能，叉状闪电的三个伤害事件同帧发生，闪电链在施法生效后 0.25 秒首次造成伤害，随后每隔 0.25 秒命中一个新目标。法力虹吸使用 ManaDrainCaster、ManaDrainTarget 和 DrainManaLightning。预览按这些观测处理特效，技能数值仍来自配置的资源目录，可能与 1.27 不同。

源表里 160 个单位和 327 个技能缺少独立介绍，2 个单位和 113 个技能缺少独立图标。网页优先使用原始信息，必要时展示关联物品、英文备注或占位符。4 个单位引用的 A01X、A01V 在技能表中没有定义。nzin 对应空白占位模型。8 个模型仍存在未匹配的贴图路径。具体 ID、模型和贴图可查 `library/coverage.json`。解析通过只代表数据结构可读，不能替代逐一视觉比对。

## 代码和参考

- `tools/assets.js` 与 `tools/models.js` 参照 zeng.mdx 中的 Layer.ReadMdx 区分 900 版短材质层，补齐 Fresnel 默认值并更新长度，在保留其余二进制块的基础上生成 1000 版兼容模型。DDS 处理包含块对齐、BC5 法线和 BC1 sRGB。环境立方体 PNG 仅取第一面。
- `tools/data.js` 参照 Unity 的 CUnitAbilities 与数据导入代码，合并 SLK、功能配置、皮肤、简体中文文本、技能元数据和状态效果。对象 ID 区分大小写。读取基础配置，不应用某张自定义地图的对象覆写。
- `tools/maps.js` 对照 ZengWar 的 War3MapW3e 与 War3MapWpm 处理地图。使用 mdx-m3-viewer 的 MPQ、W3X、MDLX 与图像解析器。
- `shared/catalog.js` 与 `web/demo.js` 对照 WarsmashModEngine 的 CDefenseType、CUnit、CAbilityHero、CAbilityBlizzard 和本地 MiscGame.txt。等级成长按累计增量截断小数。
- `tools/build.js` 固定使用 MIT 许可的 mdx-m3-viewer 5.12.0，保留其许可头。在生成的前端包中适配 BC5 通道并调整预览照明。`web/stage.jsx` 分开处理透明画布的颜色与覆盖率，避免加色粒子出现黑色方块。
