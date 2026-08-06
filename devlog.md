# CryptoPhonic — 音乐+密码学教育平台 设计方案

## 概述

CryptoPhonic 是一个面向密码科学与技术、信息安全专业大学新生的美育平台，通过**音乐**与**密码学**的交叉视角，帮助初学者建立对信息安全核心概念的直觉理解。

**核心理念**：音乐天然具有"编码-传输-解码"的通信模型，与密码学的信息处理流程高度同构。将抽象密码概念映射到听觉体验，降低认知门槛，激发学习兴趣。

**技术约束**：纯原生 JavaScript（零依赖）、Web Audio API、Canvas 2D，浏览器打开即用。

---

## 一、平台架构

```
cryptophonic/
├── index.html              # 入口（HTML 骨架）
├── README.md               # 项目文档
├── devlog.md               # 设计文档 & 开发日志
├── css/
│   └── style.css           # 全部样式（浅色主题，响应式布局）
└── js/
    ├── fft.js              # 自实现 FFT（Cooley-Tukey 基-2 蝶形算法 + Hann 窗口）
    ├── utils.js            # 工具函数（formatTime、PitchDetector、波形预计算）
    ├── audio-engine.js     # Web Audio API 引擎封装（振荡器 + 音频文件播放）
    ├── visualizer.js       # 可视化渲染（波形图 + 频谱图 + 整体波形 + 游标）
    ├── stego.js            # 音频隐写引擎（LSB / Echo / Phase Coding）
    ├── codebook.js         # 音乐密码本（CodebookModule 类）
    ├── hashing.js          # 音乐哈希（MusicHash 类：SHA-256 / pHash / 指纹）
    └── app.js              # 主控制器、Tab 路由、UI 绑定、动画主循环
```

---

## 二、五大功能模块设计

### 1. 音频可视化（Audio Visualization）

**教育目标**：理解"信号"的时域与频域表示，为隐写术和哈希奠定基础。

- **波形图**（时域）：Canvas 绘制 PCM 采样点，实时滚动
- **频谱图**（频域）：自实现 FFT → 频谱瀑布图
- **音高轨迹**：基频检测（自相关法），展示旋律轮廓
- **交互**：预置音频文件 / 正弦波发生器

**密码学映射**：将密文比特流可视化为音频信号，直观展示"信号"与"噪声"的边界。

### 2. 音频隐写术（Audio Steganography）

**教育目标**：理解信息隐藏、LSB 原理、隐蔽信道、鲁棒性与容量权衡。

实现三种隐写方法，供对比教学：

| 方法 | 原理 | 容量 | 鲁棒性 | 可听性 |
|------|------|------|--------|--------|
| **LSB 替换** | 修改采样点最低 1~4 bit | 高 | 极低 | 几乎透明 |
| **相位编码** | 在 FFT 相位中嵌入数据 | 低 | 中等 | 透明 |
| **回声隐藏** | 在回声延迟中编码比特 | 中 | 低 | 透明 |

**协议设计**（`stego.js`）：
- 自定义载荷协议：`[MAGIC(0xAE)][Flags(methodId+hasPwd)][Length(2B)][Checksum(XOR)][Payload]`
- 可选 XOR 加密：密码通过确定性散列派生 32 字节密钥
- LSB 支持密码洗牌采样顺序（Fisher-Yates + 种子 PRNG）
- 解码端支持 Auto Detect：逐方法尝试，校验 MAGIC + Checksum
- Phase Coding 存在 Hermitian 对称性隐患，需在编码端同步修改共轭 bin

**UI 交互**：
- 独立分页 Tab，与可视化模块隔离
- 编码面板：载体音频 → 选择方法 → 密码(可选) → 消息 → 生成下载 WAV
- 解码面板：隐写音频 → 选择方法(或自动) → 密码 → 显示消息 + 编码方法

### 3. 音乐哈希（Music Hashing）【已实现】

**教育目标**：理解哈希函数特性（确定性、单向性、雪崩效应、抗碰撞），以及感知哈希与密码学哈希的区别。

- **频谱峰值指纹**（类似 Shazam 简化版，`buildFingerprint` / `matchFingerprint`）：
  1. 对音频分帧（FFT 2048 / hop 1024）→ FFT → 每帧取前 3 个频谱峰值点
  2. 构造 (f1, f2) 峰对作为哈希键存入哈希表（Map<key, 帧号列表>）
  3. 匹配：对 3 秒片段提取峰对 → 查表 → 按"参考帧号 − 查询帧号"投票 → 投票峰值即为匹配偏移，并以柱状图可视化
  4. 演示：任意位置截取片段仍能匹配原曲
- **感知哈希 pHash**（`perceptualHash`）：
  1. 取音频前 ≤12s，切 8 段 × 8 个对数频率带 → 8×8 频谱能量矩阵（dB）
  2. 计算 2D DCT → 全部系数对中值二值化 → 得到 64-bit 感知哈希（二进制 + 十六进制 + 8×8 位图）
  3. 演示：修改 1 采样点 / 混入轻微噪声后汉明距离变化（0–8 bit）
- **密码学哈希类比**（`_sha256` / `_sha256Wav`）：
  - 使用 SubtleCrypto API 对解码音频（统一 16-bit WAV 字节）计算 SHA-256
  - 对比"雪崩效应"：修改 1 个采样点（翻转前 60% 内最大幅度样本），哈希约一半比特（256 中约 120–150）完全改变
  - 对比感知哈希与 SHA 的本质区别：pHash 鲁棒、SHA 雪崩

### 4. 音乐密码本（Music Codebook）

**教育目标**：理解编码、码本、查表替代、一次一密的思想雏形。

- **交互式钢琴**（已实现）：C4–B6 三 八度，21 白键 + 15 黑键，点击发声试听
- **字母 ↔ 音符映射**（已实现）：A–U → 21 白键，V–Z → 5 黑键，琴键标注明文
- **唱名标注**（已实现）：每键显示音名 + 唱名（do/re/mi…，黑键 升do 等）+ 字母
- **显示选项**（已实现）：复选框切换琴键上的音名 / 唱名 / 字母显示
- **双向联动**（已实现）：点击琴键高亮映射表字母，点击字母演奏并高亮对应琴键
- **音阶演示**（已实现）：C 大调 / a 自然小调 / C 宫五声 / 半音阶播放与高亮
- **字母歌**（已实现）：A–Z 按 ABC 歌旋律演奏（do do sol sol la la sol…）
- **文字转音符序列**（已实现）：仅 A–Z，空格为休止符，可播放
- **可编程码本**（规划）：允许用户自定义映射表（如《小星星》旋律映射到"HELLO"）
- **码本生成**（规划）：用随机数/混沌系统生成随机音序作为码本
- **OTP 演示**（规划）：用一段随机音乐作为密钥，与明文"异或"（音高索引异或）

### 5. 单表 & 多表替代密码（Substitution Ciphers）

**教育目标**：理解古典密码、频率分析、密钥空间、维吉尼亚密码。

- **单表替代（音乐凯撒 / 仿射）**：
  - 每个字母映射到一个固定音高
  - 交互：输入明文 → 听到对应音符序列 → 观察频谱图上的"频率指纹"
  - 攻击演示：频率分析工具 → 逐步破解密文 → 视觉展示统计规律
- **多表替代（音乐维吉尼亚）**：
  - 密钥词决定每音的音高偏移量
  - 演示：同一明文用不同密钥 → 频谱图差异
  - 破解演示：卡西斯基测试 → 重合指数 → 密钥长度推测

---

## 三、交互设计原则

1. **所见即所听**：任何密码操作都同时产出视觉（频谱/波形）和听觉结果
2. **从具体到抽象**：先听一段音乐密码，再看数学原理
3. **攻击/防御双视角**：每个密码模块配"加密演示"和"破解挑战"
4. **渐进式复杂度**：LSB → 相位编码 → 扩频隐写；凯撒 → 仿射 → 维吉尼亚

---

## 四、教育流程建议

```
第一周：音频可视化 → 理解"信号"概念
第二周：音频隐写术 → 理解"隐蔽信道"
第三周：音乐密码本（已实现） → 理解"编码"与"密钥"
第四周：音乐哈希（已实现） → 理解"指纹"与"单向函数"
第五周：替代密码（规划） → 理解"替换"与"频率分析"
第六周：组合应用（规划） → 综合实践
期末项目：设计一个"音乐密信"——用隐写+替代组合传递秘密信息
```

---

## 五、关键技术实现

### FFT（自实现）

不依赖第三方库，手写 Cooley-Tukey 基-2 蝶形算法，仅支持 2^N 点变换。代码约 60 行，适合教学展示。

### Web Audio API 管线

```
AudioBufferSourceNode / OscillatorNode
    → AnalyserNode (时域/频域数据)
    → Canvas 2D (实时可视化)
AudioBuffer → Stego.encode() → WAV Blob (隐写编码)
WAV File → AudioContext.decodeAudioData() → Stego.decode() → String (隐写解码)
```

### 隐写协议设计

```
载荷格式: [0xAE][Flags][Len_H][Len_L][Checksum][Encrypted_Payload]
  Flags: bit[7] = hasPassword, bit[5:0] = methodId
  Checksum: XOR over payload bytes
  加密: XOR with 32-byte derived key (password → deterministic hash)
```

### 零依赖策略

- 全部 UI 用原生 DOM API + CSS Flex/Grid
- 无 Webpack/Rollup，ES Module 或 IIFE

---

## 六、扩展方向

- **Music OTP 真随机数**：结合 Web Crypto API 生成真随机音序作为一次一密密钥
- **MIDI 集成**：支持 MIDI 键盘输入，将密码操作映射到乐器演奏
- **协作破解**：多人在线合作频率分析（WebRTC）
- **课程导出**：将演示步骤导出为交互式课件（JSON 格式，可被 LMS 导入）

---

## 开发日志

### 2026-07-26 — 项目启动 & 设计方案定稿

- 完成整体架构设计，确定五大模块：音频可视化、音频隐写、音乐哈希、音乐密码本、替代密码
- 技术选型：纯原生 JS + Web Audio API + Canvas，零外部依赖
- 确定单 HTML 文件交付形式，最高优先级是"打开即用、教学友好"
- 规划了 6 周的教学路线图，适合大一新生渐进式学习

### 2026-07-26 — 音频可视化模块实现完成

- 创建单 HTML 文件 `index.html`（约 400 行），包含全部 CSS + JS，零外部依赖
- 实现 **浅色简明主题**：白色卡片、浅灰背景、专业蓝色主调、珊瑚色强调
- 实现 **FFT**：手写 Cooley-Tukey 基-2 蝶形算法 + Hann 窗口，只依赖 `Float64Array`
- 实现 **AudioEngine** 类：封装 Web Audio API，支持三种音源：
  - 信号发生器：频率滑块 (30–2000 Hz) + 四种波形（正弦/方波/锯齿/三角）
  - 音频文件：拖入/选择，解码后循环播放
  - 麦克风：实时录音输入
- 实现 **Visualizer** 类：Canvas 双画布渲染
  - 波形图（时域）：实时连线绘制 + 零线参考 + 峰值标注
  - 频谱图（频域）：自定义 FFT 功率谱 + 渐变填充 + 峰值标记 + 频率网格
- 实现 **PitchDetector** 类：自相关法基频检测 → 显示 Hz + 音符名（如 A4）
- 信息栏：实时显示音高、峰值频率、FFT 点数、采样率、播放状态
- 响应式布局：桌面双栏、移动端单栏自适应
- `index.html` 已在 Chrome 中验证：信号发生器可正常发音、波形/频谱实时刷新

### 2026-07-26 — 音频文件大幅改进：整体波形、播放游标、点击跳转

重构音频文件模块，增加完整的播放体验：

- **整体波形图**（`drawOverall`）：加载音频后预计算波形包络（min/max 降采样），在独立 Canvas 中绘制，显示文件整体结构
- **播放游标**：红色竖线实时跟踪播放位置，随时间推进
- **视口高亮**：当前实时窗口（2s）在整体波形上用半透明蓝色区域标记，直观表明正在查看的位置
- **点击跳转**：点击整体波形任意位置，立即跳转至对应时间点；播放中跳转继续播放，暂停中跳转保持暂停
- **暂停可视化**：暂停时从 AudioBuffer 原始数据中提取切片，经 FFT 分析后仍能显示波形与频谱图，而非黑屏
- **时间显示**：当前播放时间 / 总时长（m:ss 格式），实时更新
- **播放完毕处理**：自动停止，重置播放按钮，光标停在结尾，再次点击从头播放
- **hover 提示**：鼠标悬停整体波形时显示该位置的时间

### 2026-07-27 — 代码模块化 & README

- 将单文件 `index.html`（1028 行）拆分为多文件结构：
  - `css/style.css`：全部样式
  - `js/fft.js`：FFT + Hann 窗口
  - `js/utils.js`：formatTime、PitchDetector、computeWaveformOverview
  - `js/audio-engine.js`：AudioEngine 类
  - `js/visualizer.js`：Visualizer 类
  - `js/app.js`：App 主控制器 + 启动
- 修复拆分引入的 bug：`visualizer.js` 中 `magData[idx]` → `magData[peakIdx]`
- 编写 `README.md`

### 2026-07-28 — 音频隐写模块（模块二）集成

- 集成 `AudioStego` 类为 `js/stego.js`（415 行），实现三种隐写方法：
  - **LSB 替换**：1/2/4-bit，支持密码洗牌采样位置
  - **回声隐藏**：两种延迟配置（50/120、80/200）
  - **相位编码**：FFT 帧内低频相位调制
- 实现自定义载荷协议：MAGIC + Flags + Length + Checksum + Payload
- 可选 XOR 加密：密码 → 确定性散列 → 32 字节密钥
- 解码端支持 Auto Detect：按序尝试全部方法，校验 MAGIC/Checksum
- 在 `index.html` 中添加隐写 UI 卡片，`app.js` 中添加 `_bindStegoUI` / `_stegoEncode` / `_stegoDecode`
- Phase Coding 使用 `js/fft.js` 的 FFT 类

### 2026-07-29 — 修复 Phase Coding 编码 Bug

- **问题**：`_encodePhase` 在 FFT 后修改低频 bins (2-50) 时未维护 Hermitian 对称性（`X[k] = conj(X[N-k])`），导致 IFFT 输出复数信号且只取了实部，相位信息被污染，解码时无法正确读取
- **修复**：在 `stego.js:377-379` 为每个修改的 bin `k` 同步设置 `re[N-k] = re[k]`、`im[N-k] = -im[k]`

### 2026-07-29 — UI 重构：删除麦克风 + 分页导航 + 隐写页面优化

- **删除麦克风音源**：
  - 移除 CSS 中 `.mic-btn`、`.dot`、`@keyframes pulse` 样式
  - 移除 HTML 中麦克风按钮和 `#micControls` 面板
  - 移除 `audio-engine.js` 中 `_micStream`/`_micSource`、`startMic()`/`_stopMic()` 方法
  - 移除 `app.js` 中 `_toggleMic()` 及所有 `mic` 条件分支
- **新增 Tab 分页导航**：
  - `♩ 音频可视化` / `♯ 音频隐写术` 两个 Tab
  - 可视化内容包裹在 `#tabViz`，隐写内容包裹在 `#tabStego`
  - `_bindTabs()` 处理切换，切到隐写页时自动暂停播放
- **隐写页面重新设计**：
  - 编码面板：独立文件选择器 + 音频信息栏（时长/采样率/声道/长度）+ 方法/密码/消息 + 下载链接
  - 解码面板：独立文件选择器 + 音频信息栏 + 方法(含Auto Detect)/密码 + 解码结果含编码方法名
  - 编码/解码各自维护独立的 AudioBuffer，互不干扰
- **新增 `AudioStego.decodeDetailed()`**：返回 `{ message, methodName }`，解码时可展示具体编码方法
- 新增 `_escapeHtml()` 防止解码消息 XSS
- 更新 `README.md` 和 `devlog.md` 反映当前状态

### 2026-08-01 — 音乐密码本模块（模块三）实现完成

- 新建 `js/codebook.js`（195 行）`CodebookModule` 类：
  - `_buildMapping()`：构建 C4–B6 三 八度 36 音（21 白 + 15 黑），A–Z → 连续 26 音符双向映射
  - `_buildPiano()`：白键 flex 布局 + 黑键绝对定位（按半音计算偏移），映射字母标注于琴键
  - `_buildTable()`：26 项字母 ↔ 音符全映射表
  - `_convert()`：文本（A–Z + 空格休止符）→ 音符序列
  - `_playSequence()` / `_scheduleNote()`：sine 波 + 指数包络按 0.42s/音序播放，琴键同步高亮
  - `_playNote()`：单键点击发声（AudioContext 惰性创建，兼容 webkit 前缀）
- `index.html`：新增第三个 Tab `♫ 音乐密码本` + `#tabCodebook` 内容（钢琴 / 文字转换 / 映射表），脚本按 fft → utils → audio-engine → visualizer → stego → codebook → app 顺序引入
- `css/style.css`：追加 `.piano`/`.piano-key.*`/`.cb-*`/`.module-title` 样式，媒体查询适配移动端
- `js/app.js`：构造器注册 `_bindCodebook()`；`_bindTabs()` 切换逻辑泛化为 `tab !== 'viz'` 时自动暂停播放
- 修复：`_convert()` 使用 `textContent` 却拼接 HTML 实体，改为直接使用 Unicode 字符（→、·）
- 全部 JS 通过 `node --check` 语法校验

### 2026-08-01 — 音乐密码本增强：白黑键映射 + 唱名 + 双向联动

- **映射规则重构**：A–U（21 字母）→ 21 个白键，V–Z（5 字母）→ 前 5 个黑键（C#4/D#4/F#4/G#4/A#4），替代原 A–Z 连续 26 音的方案
- **增添唱名**：`_buildMapping()` 增加 `SOLFEGE` 数组（do/升do/re/升re/mi/fa/升fa/sol/升sol/la/升la/si），琴键与映射表均显示唱名
- **琴键标注升级**：白键/黑键均显示「音名 / 唱名 / 字母」三行，黑键改为纵向 flex 布局适配
- **双向交互**：
  - 点击琴键 → 映射表对应字母 `.active` 高亮（`_highlight` 统一处理键与字母的亮起/熄灭）
  - 点击映射表字母 → 调用 `_playNote` 演奏对应琴键并高亮
  - 序列演奏时琴键与字母随音符同步高亮；`_stopAll` 同时清理两者状态
- **样式**：`.cb-item` 可点击（cursor/border/hover），黑键映射项加 `.sharp` 类弱化背景，`.active` 高亮态
- `index.html` 更新钢琴与映射表提示文案
- 全部 JS 通过 `node --check` 语法校验，映射逻辑经脚本验证（A→C4、U→B6、V→C#4、Z→A#4）

### 2026-08-01 — 钢琴界面优化：显示选项 + 音阶 + 字母歌

- **琴键显示选项**：钢琴卡片新增 3 个复选框（音名/唱名/字母），`.piano` 容器通过 `hide-note`/`hide-solfege`/`hide-letter` 类实时切换琴键标注显示；`_applyDisplayOptions()` 统一应用
- **音阶演示**：新增「音阶 & 字母歌」卡片，下拉选择 C 大调 / a 自然小调 / C 宫五声 / C 半音阶，`_playScale()` 以 0.35s/音播放并高亮琴键与字母
- **字母歌**：`_buildScales()` 内置 A–Z 26 字母的 ABC 歌旋律，`_playAlphabetSong()` 以 0.32s/音播放，同时显示「字母→音符」对照
- **重构**：原 `_playSequence` 泛化为 `_playNotes(notes, dur)`，序列/音阶/字母歌共用调度与高亮逻辑
- `index.html` 新增 `.cb-options` 复选框与音阶字母歌卡片，CSS 新增 `.cb-options`/`.cb-scale-row`/`.piano.hide-*`
- 全部 JS 通过 `node --check` 语法校验，字母歌 26 音符完整性经脚本验证

### 2026-08-04 — 音乐哈希模块（模块四）实现完成

- 新建 `js/hashing.js`（约 570 行）`MusicHash` 类，新增第四个 Tab `♬ 音乐哈希`：
  - **感知哈希**：取前 ≤12s 切 8 段 × 8 对数频带构建 8×8 dB 频谱矩阵 → 自实现 2D DCT → 中值二值化 → 64-bit；UI 展示二进制/十六进制 + 8×8 位图 Canvas
  - **鲁棒性演示**：`_mutateCopy`（翻转前 60% 内最大幅度样本）与 `_addNoiseCopy` 重算，`hamming()` 计算汉明距离（实测修改 1 采样点 0–2 bit、轻微噪声 0–8 bit）
  - **SHA-256**：`crypto.subtle.digest` 对解码音频（`AudioStego._createWavBlob` 统一为 16-bit WAV 字节）；修改 1 采样点后展示雪崩效应（实测 256 bit 中约 130 bit 翻转）
  - **频谱指纹匹配**（简化 Shazam）：分帧（2048/1024）→ 每帧 FFT 取前 3 峰值 → 峰对 (f1,f2) 哈希表；`matchFingerprint` 按帧偏移投票定位片段位置，`_drawVotes` 绘制投票柱状图
- `index.html`：新增 `#tabHash`（音频输入 / pHash / SHA-256 / 指纹匹配 四卡片）+ 脚本引入
- `css/style.css`：新增 `.mono`/`.hash-*`/`.fp-slider-label`/`#phashCanvas`/`#fpCanvas` 样式
- `js/app.js`：构造器 `_bindHash()` 实例化 `MusicHash`
- 修复：`_mutateCopy` 最初取固定 40% 处样本，可能落在近零值导致 SHA 演示无变化，改为翻转到前 60% 内最大幅度样本
- 全部 JS 通过 `node --check`；算法经 node 脚本验证（pHash 确定性/鲁棒性、SHA 雪崩、指纹在 5.5s 与子片段 5.99s 正确匹配、白噪声正确拒绝）

### 2026-08-05 — 单表替代密码（模块五 · 5.1）实现完成

- 新建 `js/substitution.js`（约 360 行）`SubstitutionModule` 类，新增第五个 Tab `♪ 替代密码`：
  - **加密**：音乐凯撒 `C=(P+k)%26`、音乐仿射 `C=(a·P+b)%26`（a 需与 26 互质，12 种可选 + b 滑块 0–25）；方法切换时动态显示密钥面板
  - **密文→音符**：复用「音乐密码本」映射（A–U→白键 C4…B6，V–Z→黑键），加密生成密文与音符序列；26 个字母键条带点击试听、播放时高亮
  - **频率指纹**：`_drawFreq` Canvas 柱状图并排绘制密文字母频率（蓝柱，rgba 79,70,229）与英语参考（灰柱 #e5e7eb），标注频率最高前三；自动统计并给出频率摘要
  - **自动破解**：暴力遍历 312 种仿射密钥（含凯撒特例 a=1），卡方检验 `_chiSquare` 选出最像英语的明文，返回检测方法（a=1→凯撒）+ 密钥 + 恢复文本 + Top 3 候选
  - **交互式猜测**：26 个「密文→猜测明文」下拉框（`_buildGuessTable`），改动任一实时重算恢复明文（`_renderRecover`）、卡方与正确映射数；`显示原始明文对照` 复选框比对
- `index.html`：新增 Tab 按钮 + `#tabSub` 两卡片 + script 引入 `substitution.js`
- `css/style.css`：新增 `.sub-enc`/`.sub-key-btn.*`/`.sub-guess-grid.*` 等样式，移动端单栏
- `js/app.js`：构造器注册 `_bindSubstitution()` 实例化 `SubstitutionModule`
- 修复：`_crack` 构建映射时 `best.dec`（去空格）与 `cipherLetters`（含休止 -1）索引错位，改为独立 `decIdx` 游标对齐
- 修复：`_matchScore` 破解结果"与真实明文对比 XX/XX 个字母一致"同样因 `dec` 去空格与含空格的 `plainLetters` 索引错位导致计数不正确，改为按 `decIdx` 游标只对字母逐位比较（正确解密时 pangram 应显示 35/35）
- Class 命名注意：条带按键用 `.sub-key-btn`，避免与密钥面板容器 `.sub-key` 冲突
- 全部 JS 通过 `node --check`；算法经 node 脚本验证（凯撒/仿射加解密、312 密钥破解在含 26 字母的 pangram 上全部命中正确密钥），集成测试 17 项全部通过（含含空格明文的映射对齐、交互式猜测实时更新）

### 2026-08-06 — 维吉尼亚多表替代密码（模块六）实现完成

- 新建 `js/vigen.js`（约 555 行）`VigenereModule` 类，新增第六个 Tab `♭ 维吉尼亚`：
  - **维吉尼亚加密**：`C = (P + K) mod 26`，密钥词循环移位；同一明文不同密钥 → 密文旋律完全不同
  - **频率分析**：`_drawFreq` Canvas 柱状图展示密文字母频率分布，维吉尼亚会将分布"压平"令单表分析失效
  - **重合指数 (IC)**：`_indexOfCoincidence` 计算密文的平均重合指数，对比英语（0.066）和随机文本（0.038），判断是否为多表替代
  - **卡西斯基测试**：`_kasiski` 三连字重复间距分析，统计间距的公因数推断密钥长度
  - **密钥长度检测**：`_analyze` 自动检测密钥长度（IC 法 + 卡西斯基），结果可视化为 IC 柱状图
  - **逐列频率分析**：`_recoverKeyAt` 按密钥长度分组，每组用单表凯撒破解（卡方检验 `_caesarShift`），恢复完整密钥
  - **密文音乐播放**：26 个字母键条带试听 + 播放时高亮同步，感受多表替代的复杂性
  - **交互式恢复**：可调密钥长度滑块，实时重新计算恢复的明文，显示与原文的匹配度
- `index.html`：新增 Tab 按钮 `♭ 维吉尼亚` + `#tabVig` 四卡片（加密/频率分析/密钥长度检测/恢复明文）+ script 引入 `vigen.js`
- `css/style.css`：复用 `.sub-key-btn` 样式，新增 `.vig-*` 系列样式
- `js/app.js`：构造器注册 `_bindVigenere()` 实例化 `VigenereModule`
- 算法验证：维吉尼亚加密/解密、重合指数计算、卡西斯基测试、逐列凯撒破解全部正确
- 全部 JS 通过 `node --check`

### 2026-08-06 — 沉浸式工作台 UI 重构（Phase 1 设计系统 + Phase 2 试点模块）

解决原界面「布局拥挤、缺乏引导」问题，重设计为「沉浸式工作台」架构（浅色精致主题 + 学习路线图首页 + 壳+试点先行节奏）：

- **设计令牌**：`css/style.css` 全量重写，CSS 变量统一颜色/圆角/阴影/间距，浅色精致主题
- **新布局壳**：`侧边栏(264px) + AppBar + 工作区`，替代原 1100px 单栏卡片堆叠
  - AppBar：当前模块面包屑 + 全局音频播放状态 chip（播放时脉冲动画）
  - 侧边栏：Logo、学习路线、六大工作台导航、完成度 ✓、进度条、使用指南按钮
  - 移动端：抽屉式侧栏（汉堡菜单），`max-width:960px` 断点
- **学习路线图首页**（新默认落地页）：`#tabHome` + hero + 7 张课程卡（周次/图标/概念标签/完成态），点击进入工作台，第 7 周「组合应用」置为锁定态
- **StepWizard 四步向导**：新增 `js/wizard.js`（约 50 行），①概念 → ②观察 → ③实验 → ④洞察
  - 试点改造「音乐密码本」「音乐哈希」两模块为四步流程
  - 概念/洞察卡片含教学叙事与「密码学映射」升华卡 + 标记完成按钮
- **进度持久化**：`localStorage`(`cryptophonic:v1`) 记录访问/完成状态，侧栏进度条与路线图实时刷新
- **首次使用引导**：3 步使用指南遮罩，首次打开弹出，侧栏可重看
- **零回归**：全部模块类零改动，仅重构 HTML 骨架与 CSS；保留全部 152 个元素 ID
- 验证：全部 JS 通过 `node --check`；Chrome 无头渲染（路线卡/钢琴/映射表/字母条均正常注入、无控制台错误）+ iframe 交互测试（路由切换、向导导航、完成标记、进度同步）全部通过

### 2026-08-06 — 沉浸式工作台 UI 重构 Phase 3（四步向导全铺开）+ 色彩体系改为蓝色

- **六模块全部工作台化**：将「音频可视化」「音频隐写术」「替代密码」「维吉尼亚」4 个剩余模块套入 StepWizard 四步向导，至此 6/6 工作台统一为 ①概念 → ②观察 → ③实验 → ④洞察
  - 可视化：②观察=信号源选择（振荡器/文件），③实验=播放 + 波形/频谱 + 音高检测
  - 隐写：②观察=选择载体音频，③实验=编码嵌入 + 解码提取双面板
  - 替代：②观察=加密生成密文音乐，③实验=频率分析破解 + 交互式猜测
  - 维吉尼亚：②观察=加密，③实验=IC/卡西斯基密钥长度检测 + 逐列恢复
  - 每模块配概念/洞察教学卡（核心概念 + 密码学映射 + 标记完成按钮）
- **色彩体系改为蓝色**（原靛紫 → 蓝）：
  - 令牌：`--primary: #2563eb`、`--primary-strong: #1e40af`、`--primary-soft: #eff6ff`、`--primary-line: #bfdbfe`
  - 渐变伙伴 `#7c6ff0 → #60a5fa`、阴影 `rgba(79,70,229…) → rgba(37,99,235…)`、高亮 `#c7cdff → #bfdbfe`
  - 同步更新 4 个 JS 文件的 Canvas 画布颜色（visualizer / substitution / vigen / hashing）
- 验证：全部 JS 通过 `node --check`；152 个元素 ID 无缺失；6 向导 24 面板结构完整；Chrome 无头渲染 + iframe 交互测试（6 模块路由切换、向导导航、完成标记、进度同步）全部通过；无头检查计算样式确认蓝色 `rgb(37,99,235)` 实际生效

### 2026-08-06 — 界面优化：重置进度 + 频率图修复 + 密文音乐播放控制

- **重置学习进度**：侧栏新增「重置学习进度」按钮（confirm 确认后清空 `cryptophonic:v1`）；新增 `_renderRoadmapDone()` 使路线图卡片完成态可实时刷新，`_complete()` 时同步更新路线图卡片
- **修复频率图不显示（替代 / 维吉尼亚）**：根因是 `_drawFreq/_drawIc` 在向导「实验」步隐藏（`display:none`）时 `getBoundingClientRect()` 返回 0，画布 buffer 被设为 0 尺寸 → 图表空白/错位
  - 两模块画布绘制加尺寸守卫（W/H < 4 时跳过）
  - 新增公开方法：`SubstitutionModule.refreshFreq()`、`VigenereModule.refresh()`
  - `app.js` 向导 `onChange` 钩子：切换到「实验」步（index 2）时自动重绘两模块画布
- **密文音乐播放控制（替代 / 维吉尼亚）**：`_play()` 重构为 播放/暂停/继续 切换状态机，新增 `_start/_resume/_pause/_restart/_finish/_scheduleFrom/_updatePlayBtn`
  - 暂停记录 `_elapsed`（AudioContext currentTime 偏移），继续从断点调度剩余音符，重新开始清零从头播放
  - `_highlight` 追踪定时器，`_stopAll` 统一清理（修复暂停后琴键高亮残留）
  - UI：播放按钮变为「播放/暂停/继续」切换 + 新增「重新开始」按钮（`.sub-play-row` 双按钮行）
- 验证：全部 JS 通过 `node --check`；152+ ID 无缺失；Chrome 无头交互测试全部通过（画布尺寸 815/830 且有像素内容、freq 框位于检测按钮上方、播放暂停/继续/重启状态正确、重置后进度/路线图/计数全部清零）

### 待办

- [ ] 模块五增强：单表替代的攻击可视化（逐步"已知明文→猜字母"过程动画）
- [ ] 模块五增强：维吉尼亚破解的逐步可视化（密钥长度检测 → 逐列频率分析 → 密钥恢复过程动画）
- [ ] 模块三扩展：可编程码本（用户自定义映射表）、码本生成、OTP 演示
- [ ] 内置示例数据（"Hello World" 加密为音符序列）
- [ ] 模块四增强：音高/变速扰动下的 pHash 演示、指纹库多曲匹配
- [ ] 跨浏览器集成测试
- [ ] 模块六增强：密钥长度自动检测的可视化解释（IC 柱状图的"峰"如何对应真实密钥长度）
- [ ] 模块六扩展：已知明文攻击演示（给定部分明文-密文对，推断密钥）
- [ ] 组合应用模块：将隐写+替代组合传递秘密信息的综合实践
