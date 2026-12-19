# 星环战纪

游戏大厅提供协作冒险「元素远征」和四路塔防「霜环守望」。支持单人存档和 1 至 4 人协作。守卫、敌人、建筑、地表贴图、部分技能网格和声音来自本机提供的 War3 资源库。资源包生成后，运行时只需启动 game 服务。

## 在线游玩与自动发布

[打开 GitHub Pages 单人版](https://war.ihaiu.com/)。支持 WebGPU、WebGL 2、音效和本地存档。组队和断线重连需要 Node.js 服务，使用下方局域网模式。

推送到 `main` 的游戏目录或[发布工作流](../.github/workflows/pages.yml)有改动时，GitHub Actions 会先执行测试，再构建并发布 `game/dist`。可在 [Actions](https://github.com/ihaiucom/game_zeng_war/actions/workflows/pages.yml) 查看部署结果或手动运行。发布源为 GitHub Actions。

在 `game` 目录执行 `npm ci` 和 `npm run pages` 可以在本地生成相同的静态文件。构建使用清单挑选模型、贴图、图标和音频，不会打包服务端、资源转换工具或本机依赖。请勿在 `dist` 中存放其他文件，重新构建会替换该目录。

## 在电脑上玩

仓库已包含运行资源。安装 Node.js 22.12 或更高版本，在仓库根目录运行以下命令。

```powershell
Set-Location .\game
npm ci
npm start
```

打开 [本机游戏](http://127.0.0.1:4180/)，首次点击或按键后播放音乐。默认仅监听本机。若 4180 正在使用，可以设置 `$env:PORT = '4181'` 后再启动。

### 重新转换资源（可选）

只有需要更新 3D 资源时才需要与 [War Atlas](../war3-resource-library/README.md) 相同的本地资源。在仓库根目录打开 PowerShell，执行下列命令。

```powershell
Set-Location .\war3-resource-library
npm ci
# 已有 library/models.json 和 library/textures.json 可跳过下一行
npm run convert
Set-Location ..\game
npm ci
npm run assets
npm start
```

当前使用的资源文件已加入版本控制。`assets/` 中新增文件默认忽略，增加材质或音频时要检查清单，确认可发布后用 `git add -f` 添加对应文件。

战役标题旁和右上角齿轮里会显示渲染方式和资源版本。浏览器优先使用 WebGPU，启动失败会尝试 WebGL 2。加载失败时可以重试，霜环守望另有 2D 兼容版。触屏设备和窄屏使用经典低模，普通桌面使用高清包。也可直接打开[轻量 3D 版](https://war.ihaiu.com/?renderer=webgl)。单独重建手机包可运行 `npm run assets:mobile`。请参阅[渲染与资源管线](../game-design/rendering.md)。

## 元素远征

从大厅进入战备营地，选择职业和难度。点击技能位打开法术书，选择两枚元素合成，或直接从 15 个带图标的配方中选取。菜单可切换自动、桌面键鼠和手机触控，设备会记住选择。

- 桌面右键移动或追击，按住右键持续移动。A 后左键攻击移动，S 停止。按住 Q、W、E 瞄准，松开施法，右键取消。R 终极技，F 朝鼠标闪避，B 商店。
- 手机左下按住拖动摇杆，右下长按普攻追击。轻点技能自动选敌，拖动瞄准，拉远或移至取消区放弃施法。
- 每座遗迹有三批守军和一位领主。击杀可得金币，每过一关全队升 1 级并获得 1 点，只能在战备营地加点。3 级解锁终极技，5 级强化。战斗中可按职业推荐购买、预购、出售装备。6 个槽位，8 条路线，每条 3 阶，满阶解锁额外效果。
- 在「远征路线」查看场景、地形效果和精英特点。全队倒地可由队长选择重试，回到本关出发时的营地，撤销本次失败尝试的收益和交易。
- 红色区域即将受到攻击。坠星和撼地可以打断首领蓄力，打断后首领暂时免疫打断。靠近倒地伙伴 1.8 秒可救援。
- 房间内由全部在线玩家准备后出发。队友掉线由伙伴接管，全员离线暂停，10 分钟内可从大厅重连。返回大厅保留席位，点击房号再选「释放席位」可立即离队。

在 `game` 目录运行 `npm run balance:elements` 可重现普通与挑战两档的 1 至 4 人战斗模拟。要从本机资源库重建桌面、手机包和图标图集，运行 `npm run assets:elements`。

参阅[调研](../game-references/elements.md)、[玩法设计](../game-design/elements.md)和[接入其他玩法](../game-design/platform.md)。

## 霜环守望

在战役菜单上方切换区域。每区首章都可以直接进入，普通通关后解锁本区下一章和该章的精英难度。接受重新出征会替换当前单人对局，历史战绩保留。

| 区域 | 章节 | 推荐战术 |
| --- | --- | --- |
| 霜环山脉 | 翡翠谷、余烬峡口、霜月回廊 | 练习分路、转职、悬赏和破盾 |
| 远海群岛 | 潮汐港、鎏金驿道、紫晶裂谷 | 涨潮前冻结，半程前截金，群攻拦住分裂的晶灵 |
| 天穹遗迹 | 逐风台地、落雷神殿、日蚀王座 | 利用风台轮替，在落雷圈内减速，日蚀前冻结敌人 |

1. 先在两翼各补一座输出塔。点上方敌情栏查看下一波的进攻路线、怪物构成和战备补给。接取悬赏会强化这一波敌军，守住所有敌人可多得金币。
2. 点击守卫查看射程和战绩。可切换选敌优先级、升级或出售。凑齐三个同职业守卫激活羁绊，升至三级时二选一转职。
3. 默认关闭「选择战利品」，每个奇数波结束全军自动练兵，每阶伤害 +12%、射程 +4。点右上角齿轮，在「设置与玩法」打开开关，之后可三选一，每局可刷新一次。已获得的效果保留，关闭时未领取的选择会转为练兵。组队共享房间设置。每四波迎战领主，留意治疗、震慑和狂暴提示。
4. 守住晶塔得一星。结算时耐久至少 20、完成至少三次悬赏各加一星。最高分和星数在浏览器内按章节与难度保存。

实际攻击过的守卫每波积累一次历练，第 2、5、8 次各增加 8% 伤害，第 5 次再加 12 射程，第 8 次再缩短 10% 攻击间隔。升级与转职保留历练，出售后重置。高台、熔炉、灵泉分别增加射程、伤害、攻击速度，点空地可查看。

| 新守卫 | 应对场景 | 搭档各一名即可激活 |
| --- | --- | --- |
| 巫医 | 毒伤抑制回复，并阻止幽魂闪跃 | 与冰弓配合，直接攻击减速或中毒的敌人增伤 25% |
| 圣使 | 标记高血量目标，让其他守卫集火 | 与炎炮搭配，双方射程 +22 |
| 蛮锤 | 范围震击，击退风翼等非首领单位 | 与雷法搭配，双方攻击间隔缩短 12% |
| 破法 | 优先破盾，转职后可弹射或沉默骨祭司和领主 | 与游侠搭配，双方直接攻击半血以下敌人增伤 35% |

| 功能 | 鼠标或触屏 | 桌面快捷键 |
| --- | --- | --- |
| 建造 | 点卡片和金色加号，先后顺序不限，窄屏点 ⇄ 翻页 | 1 至 8 选塔，Esc 取消 |
| 开波 | 右下方金色按钮 | 空格 |
| 霜爆 | 蓝色雪花，全场扣血和冻结 | Q |
| 星陨 | 点星陨再点敌群，破盾并造成范围伤害，击杀充能 | E |
| 暂停 | 右上角暂停键，单人可用 | P |
| 倍速 | 单人点 1× 或 2× 切换 | — |
| 玩法与性能 | 右上角齿轮 | — |
| 移动与缩放镜头 | 拖动平移，滚轮、双指或右侧加减号缩放，准星复位 | 按住右键或 Shift 拖动改变朝向与俯角 |
| 环绕镜头 | 右侧摄像机按钮，再按恢复全景 | C |
| 声音 | 设置里分别调整音乐与环境、战斗音效 | M 静音或恢复 |

## 手机和局域网组队

在同一可信网络下运行。已有本机服务时可另开端口，两个设备要访问同一台服务。下例从 game 目录启动。

```powershell
$env:PORT = '4181'
npm run lan
```

命令会列出可用 IPv4 地址。选择电脑 Wi-Fi 或以太网的局域网地址，在电脑和手机打开同一个网址。手机上的 127.0.0.1 指向手机自身。绑定地址由 HOST 决定，局域网命令默认监听全部 IPv4 接口。

- 点右上角「组队」创建房间，其他人输入 6 位房间码或打开邀请链接后点「加入」。要跨设备分享链接，请从可以被队友访问的地址进入游戏。
- **普通局域网 HTTP 地址可直接玩 3D**。在支持 WebGL 2 的浏览器中打开，点「设置与玩法」可确认当前渲染方式。
- **手机测试 WebGPU 时请用设备信任的 HTTPS 地址**。可在运行命令前设置 TLS_CERT 与 TLS_KEY，分别指向匹配访问主机名的 PEM 证书链及私钥。也可以由 HTTPS 反向代理同时转发页面和 /team 的 WebSocket 升级请求。避免将证书私钥放入项目。
- 单人指令和战斗状态周期性写入当前浏览器的 localStorage。切换至组队或压测会保留单人进度。不同域名和端口的浏览器存储相互独立。
- 组队由服务器计算。所有在线队员共用金币、耐久、建筑和法术，任何队员均可开波。只要有人在线就继续推进。断线后自动重试，刷新原标签页自动恢复。关掉标签页后，在同一浏览器、同一站点的「组队」中可以选择「恢复上次的房间」。该入口只保留最近一次的席位，恢复会接管该席位的连接。
- 断线席位保留 10 分钟。全员离线后暂停。主动退出立即释放席位。服务重启会清空内存房间。此版本未部署公网服务、账号系统或跨服务器持久化。

## 性能与回归

- 「设置与玩法」中打开「性能数据」查看后端、帧率、P95 帧间隔、怪物数和渲染倍率。待机时主动降帧。选择「180 怪同屏压测」可持续补怪并统计平均帧率。右下角可随时退出压测。
- `npm test` 使用 Node 测试战斗、存档、替换地图和真实 WebSocket 会话。
- `npm run bench` 只测战斗逻辑加快照生成，记录见[性能验收](../game-design/performance.md)。

## 代码入口

| 文件 | 责任 |
| --- | --- |
| [catalog.js](src/platform/catalog.js) 和 [lifetime.js](src/platform/lifetime.js) | 大厅注册、战局暂停与资源释放 |
| [elements/engine.js](src/elements/engine.js) 和 [magic.js](src/elements/magic.js) | 元素远征的分队、战斗步进、首领、法术和伙伴 |
| [elements/client.js](src/elements/client.js) 和 [view.js](src/elements/view.js) | 营地、战场交互、联机同步、3D 场景和预警 |
| [core/world.js](src/core/world.js) | ECS 组件列、指令、攻击系统、固定步进、存档与快照 |
| [core/rules.js](src/core/rules.js) | 塔与怪物的属性、费用、升级和冷却 |
| [core/skills.js](src/core/skills.js) | 施毒、禁疗、圣印、震击、破盾与状态计时 |
| [maps/biomes.js](src/maps/biomes.js) 和 [view/relief.js](src/view/relief.js) | 章节的地形加成、增援编队与地表高度 |
| [core/tactics.js](src/core/tactics.js) | 转职、羁绊、补给、战利品、评级与计分 |
| [campaign.js](src/campaign.js) | 章节选择、战报、奖励、结算和本机战绩 |
| [maps/valley.js](src/maps/valley.js) | 地图 ID、曲线路线、建造点、波次、胜负条件 |
| [maps/frontiers.js](src/maps/frontiers.js) 和 [core/conditions.js](src/core/conditions.js) | 群岛与遗迹的地图定义、战场规则与计时 |
| [frontier-art.js](src/view/frontier-art.js) 和 [themes.js](src/view/3d/themes.js) | 关卡插画、地表色调与场景灯光位置 |
| [tools/pack.mjs](tools/pack.mjs) 和 [poses.mjs](tools/poses.mjs) | 读取本机 MDX、DDS、FLAC，采样骨骼动作并打包 |
| [renderer.js](src/view/3d/renderer.js) 与 [shaders.js](src/view/3d/shaders.js) | 3D WebGPU 管线、蒙皮、材质、阴影与后处理 |
| [webgl.js](src/view/3d/webgl.js) 与 [glsl.js](src/view/3d/glsl.js) | 局域网 HTTP 等环境的 WebGL 2 渲染管线和着色器 |
| [batches.js](src/view/3d/batches.js) | 两种 3D 渲染方式共用的动作采样、模型分组与特效实例 |
| [world.js](src/view/3d/world.js) 和 [land.js](src/view/3d/land.js) | 3D 镜头、选中、插值、环境物件与技能 |
| [audio.js](src/audio.js) | Web Audio 混音、立体声定位、快捷静音和音量记忆 |
| [view/scene.js](src/view/scene.js) 与 [view/gpu.js](src/view/gpu.js) | 2D 兼容场景与精灵图集 |
| [main.js](src/main.js) | 游戏模式、输入、帧循环、存档和界面 |
| [net.js](src/net.js) 与 [server.mjs](server.mjs) | 房间、重连、快照广播、HTTP 和 HTTPS |

进一步阅读[战斗核心](../game-design/battle.md)、[地图玩法](../game-design/map.md)与[参考记录](../game-references/README.md)。
