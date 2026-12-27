# 短句自然拼读词块录音

读整句页的 305 种词块提供两种口音。已有的 87 种复用对应录音，其余词块用相同的 Cori 英式女声和 Kokoro Bella 美式女声单独朗读。分块录音与完整例句各自调用。

词块文本和文件标识记录在 `data/teacher-library/minjiao-grade3-upper-2024-block-audio.json`。制作工具为 `tools/generate_sentence_block_audio.py`，沿用下方的模型许可和声学检查。

---

# 闽教版三年级上册教学词库录音

三年级上册的 179 张单词／短语卡及 179 条原创配套例句，共 357 种不同的朗读文本，均提供英式和美式静态 MP3。147 种文本复用既有录音，其余 210 种文本补录两种口音，共新增 420 段。补录沿用 Cori 英式 RP 女声和 Kokoro `af_bella` 美式女声，保留既有录音文件。它们是合成教学录音，并非出版社官方配音。

新录音逐条检查解码、响度和峰值，按既有的 -16.7 LUFS 目标进行响度匹配。单词保持独立朗读，例句按完整语句制作，不拼接单词录音。例句中的 read 采用现在时 /riːd/，close 采用动词 /z/，present 采用礼物的名词读音。英式 DJ 显示、词条原文及配套例句不因补录而改写。

逐条原文、口音、模型文件标识、音素和声学测量记录见 `data/teacher-library/minjiao-grade3-upper-2024-audio.json`；制作工具为 `tools/generate_teaching_material_audio.py`。运行网站只播放静态 MP3，不需要模型或语音 API。制作沿用下列模型及许可证，响度测量使用 `pyloudnorm==0.2.0`。自动检查不等同于真人逐条听审。

---

# 学生端英式和美式发音

学生端新增英式英语选项。原有 3,531 个录音条目和 61 个展开缩写的完整词组及例句，均提供英式录音。英式使用单一 Cori 女声及英式 RP 发音前端。美式沿用 Kokoro `af_bella`，补录 apple 及 61 个展开缩写录音。播放器按照学生的发音设置选择对应静态 MP3。

已对原有 3,531 个录音进行解码、响度和峰值测量，对偏离目标的录音制作响度匹配版本。新录音采用相同检查。完整原文、所用音素、文件标识、响度及模型版本记录在 `data/student-pronunciation.json`。音标显示使用英式 DJ，26 条展开缩写的表达补齐对应音标，并修正 microwave 的 /əʊ/ 标注。自动检查覆盖所有内置资源，另复核 use、close、read、wind、thirteen、refund 等重点词的词义和重音。

英式制作使用 Piper、`en_GB-cori-medium`、eSpeak NG 英式 RP 前端。Cori 模型卡标注 UK English female、LibriVox public domain 数据集，完整模型卡见 `licenses/piper-cori-model-card.md`。英式模型发布来源为 https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_GB-cori-medium.tar.bz2 。美式模型、声音及许可见下方既有记录。

制作依赖为 `piper-tts==1.9.2`、`kokoro-onnx==0.6.0`、`misaki-fork[en]==0.9.6`、`numpy`、`soundfile`、`pyloudnorm==0.1.1` 及 FFmpeg。配音为合成语音。自动声学和音素检查的范围不包括真人逐条听审。教师自行上传的录音保留上传内容，发音选择适用于内置录音。

---

# 动作、描述与表达新增 GA 录音

2026-11-02 按用户本次明确要求，为 C08 339 条词汇及例句制作缺少的录音：新增 **514 段**（201 段词条／短语、313 段完整例句），163 处复用旧录音；新例句 “We are in the same class.” 在本包复用一次。原 **3017 段**保持 SHA-256，总数 **3531 段**。

沿用 Kokoro-82M v1.0 FP32、`af_bella` GA 声音、Misaki-fork en-US 0.9.6；词条速度 0.92、短语／整句 0.9，24 kHz 单声道，词条 96 kbit/s、短语／整句 128 kbit/s，-16 LUFS / -1.5 dBTP。整句一次制作，保留句尾及首尾留白。现在时 read 按 /riːd/，动词 use 按 /juːz/，动词 close 使用原 `close::verb` /z/ 录音。DJ 英式显示保持上传原值，与 GA 发音分开。

实际原文、音素、模型和文件 SHA-256 见 `data/actions-expression-audio-generation.json`；339 组映射见 `data/actions-expression-audio-map.csv`。网页只播放静态 MP3，不调用浏览器 TTS、不需要 API。原录音不重新制作。自动解码／声学与音素核对不等于真人逐条发音认证；制作依赖与模型不随部署包发布。许可与来源沿用下方记录。

---

# 出行与社会新增 GA 录音

2026-10-27 按用户明确要求，为 C07 词汇和例句制作缺少的录音：新增 **401 段**（187 段词条、214 段完整例句），32 处复用旧录音，3 处重复词 driver／pilot／bridge 共用本包词条录音。原 **2616 段** MP3 全部保持 SHA-256，总数 **3017 段**。

使用与前包相同的 Kokoro-82M v1.0 FP32、`af_bella` GA 美式声音、Misaki-fork en-US 0.9.6，单词速度 0.92、短语／句子 0.9；24 kHz 单声道，词条 96 kbit/s、短语／句子 128 kbit/s，-16 LUFS / -1.5 dBTP。整句一次制作，沿用既有句尾语调流程。DJ 英式音标保留源 JSON，不参与 GA 发音生成；保留源英式词汇及货币名称，不改写为美式词条。refund／discount／entrance 使用源名词义对应的重音。

模型、声音、实际原文、音素与文件哈希见 `data/travel-social-audio-generation.json`，218 组词条／例句路径见 `data/travel-social-audio-map.csv`。依赖和模型不进入部署包，网页仅播放已生成的静态 MP3，不需要 API。许可证与声音来源沿用下方记录。

---

# 动物与自然新增 GA 录音

2026-10-26 按用户本次明确要求，仅为新增 C06 词汇与例句补充 **447 段**录音。原 **2169 段 MP3** 保持 SHA-256；相同读音复用原文件，总共 **2616 段**。网页直接播放随包 MP3，不使用浏览器 TTS，不需要 API Key。历史“只接入录音”约束对应原 610 段录音接入阶段；本次新词录音由本次用户请求授权，旧录音不重新制作。

沿用 Kokoro-82M v1.0 FP32、`af_bella` GA 和 Misaki-fork en-US 0.9.6，单词 0.92、整句 0.9；整句一次制作，24 kHz 单声道 MP3，-16 LUFS / -1.5 dBTP。`lead` 采用牵引绳 /liːd/，`desert` 采用沙漠的名词读音，`ewe` /juː/、`salmon` 的静音 l 与 `orangutan` 词尾 /n/ 的音素已复核；保留源 DJ 英式显示，不将其用于生成美式音频。元数据与每条路径见 `data/animal-nature-audio-generation.json`、`data/animal-nature-audio-map.csv`。自动音素与声学核对不等同于人工逐条发音认证。

模型、依赖和缓存不随网站发布。可选制作工具为 `tools/generate_animal_audio.py`，许可与模型来源沿用下方原记录。

---

# 本次饮食与健康词包

用户明确要求为 C05 新词制作 GA 美式录音。上传包包含 218 条词汇、DJ 英式音标和例句，没有 MP3；本次沿用既有 Kokoro/Bella GA 声线，新增 417 个静态录音，同读音复用已有文件。原 1752 个 MP3 逐字节保持，总数 2169。运行网页不调用 TTS，不需要语音 API 或模型。

DJ 英式音标、英式拼写和例句保留；herbal tea 的 GA 发音使用不发音的 h，显示音标仍为上传的英式形式。`cold (feeling)` 的括号仅为词义标签，实际单词朗读为 cold，与感冒例句独立映射。新词和完整语句映射位于 `data/food-health-audio-map.csv`，音素、模型与文件哈希位于 `data/food-health-audio-generation.json`。

沿用前包的 24kHz 单声道、单词 96kbit/s／语句 128kbit/s、-16LUFS / -1.5dBTP 及首尾留白。完整句子独立生成，不拼接单词；原录音不重新生成或处理。自动解码、峰值和音素检查不等于真人逐条发音认证。制作依赖、模型与缓存不随网站分发。

---

# 本次家庭与日常生活词包

用户明确要求为 C04 新词生成 GA 美式录音。源 ZIP 包含 200 条词汇与 DJ 英式音标，没有 MP3。本次沿用既有本地 Kokoro/Bella GA 声线，新增 365 个录音；复用同读音的已有资源，原 1387 个 MP3 的 SHA-256 保持，总数 1752。运行网页播放静态 MP3，无需语音服务或 API Key。

原词条、英式拼写、DJ 音标与完整例句保持。新例句中的 read/reads 明确使用现在时读音，live/lives 使用居住义，close 动词发 /z/，use 动词发 /z/；cloth 与 clothes 的尾辅音分开。元数据位于 `data/family-daily-audio-generation.json`，逐词／例句路径见 `data/family-daily-audio-map.csv`。

制作模型与声音哈希、24kHz 单声道、单词 96kbit/s／语句 128kbit/s、loudnorm -16LUFS / -1.5dBTP、首尾留白及完整句子独立生成均沿用前包规范。自动哈希/浏览器解码/削波与音素复核不等于真人逐条发音认证。制作环境和缓存不随网站分发。

---

# 本次学校与学习词包

用户明确要求为 C03 新词生成 GA 美式录音。源 ZIP 包含 198 条词汇和 DJ 音标，没有 MP3。本次沿用现有本地 Kokoro/Bella 声线，新增 359 个录音，其余相同读音复用现有资源；原 1028 个 MP3 的 SHA-256 保持。制作环境无需用户配置 API，运行网站不调用 TTS。

新增清单位于 `data/school-learning-audio-generation.json`，包含原文、实际 GA 音素、疑问/陈述语调、模型与文件 SHA-256。PE 按两个字母读；read 使用现有 /riːd/ 单词录音，新例句中 read 的一般现在时明确使用 /riːd/，close 动词复用原 /z/ 录音；项目名词 project 按首音节重读。原上传拼写、DJ 音标和例句均保留，英式拼写不擅自改为美式拼写。

新 MP3 使用 24kHz 单声道，单词 96kbit/s，语句 128kbit/s，loudnorm -16LUFS / -1.5dBTP，保留词尾并加短首尾留白；完整例句一次生成，不拼接单词。自动解码、哈希、响度与削波检查不能替代真人逐条发音认证。

原词包来源与模型许可记录如下。

# 时间与自然新增 GA 录音

2026-10-26 按用户本次明确要求，为新增 C02 词汇和例句制作缺失录音。共新增 **418 段**，与原 **610 段**合计 **1028 段 MP3**。原 610 段文件保持原始 SHA-256，不重新生成、替换或处理。网站直接播放已制作文件，不要求 API Key，不调用浏览器语音合成。

新增内容使用与原制作工具相同的 Kokoro-82M v1.0 FP32、`af_bella` GA 美式声音和 Misaki-fork en-US 0.9.6。模型与声音文件 SHA-256 和实际音素、原文、路径见 `data/time-nature-audio-generation.json`；全量文件校验见 `reports/all-audio-sha256.json`。显示的 DJ 英式音标保持上传 JSON 原值，不用于合成美式音频。

单词速度 0.92，短语/整句速度 0.9；整句一次生成，沿用保守句尾语调处理，不拼接词录音；24 kHz 单声道，单词 96 kbit/s、短语/句子 128 kbit/s，新增录音按 -16 LUFS / -1.5 dBTP 统一响度。`wind` 按“风”读 /wɪnd/。自动解码及音素核验不等同人工逐条发音认证。

运行网页无需模型。可选制作工具为 `tools/generate_time_nature_audio.py`，依赖及模型放在仓库外；同一模型、声音、许可来源沿用下方记录。

---

# 原有 610 个 MP3 录音来源（保持不变）

原录音接入阶段只使用用户提供的 `语音包.zip` 中的 610 个 MP3，未调用 TTS、未重新生成、未再次处理或替换任何音频，也不需要 API Key。

- 609 段由录音包提供者从原项目提取并统一响度。本次逐文件复制，SHA-256 校验清单见 `reports/source-audio-sha256.json`。
- `audio/en-us/word/apple.mp3` 是包内已经提供的本地 **eSpeak** 临时美式测试录音，音色可能与原 Bella/Kokoro 录音不同。本次未生成该录音。
- 显示采用 DJ 英式音标；音频按提供包的 GA 美式英语标注处理，不使用音标字符串寻找或合成音频。
- 录音接入阶段的 apple、book 独立试听数据保留作来源归档；当前仅仓库版本不再展示独立试听词，orange、please 继续使用原有仓库词条。
- `audio-manifest.json` 与两个映射 CSV 原样保留。原有音素、语调测量资料属于历史元数据；本次不声称重新合成或完成新的人工发音认证。
- 许可文本保留在 `licenses/`。以下为原项目已有录音的来源记录，并非本次执行的生成步骤。

---

# GA 美式发音音频

书面音标只使用 DJ 英式符号；词条、英文例句、已有课程与音标例词的朗读均采用 GA 美式英语。
音标标注与配音分别维护，保留两种口音正常存在的元音和 r 音差异。音频由模型生成，非人教版官方录音。

- 模型：Kokoro-82M v1.0，Apache-2.0。
- 声音：`af_bella`（American English）。独立单词用模型速度 0.92 清晰生成；完整语句使用 0.9 小学生适中语速，均保持原始音高。
- 发音前端：Misaki-fork 0.9.6 美式英语词典；使用模型约定的音素格式。未收录的人名使用 Misaki 自带、经过格式转换的美式 eSpeak 回退，不把原始 eSpeak 音素直接送入模型。
- 语句处理：整句话一次生成，保留原文标点与上下文重音、弱读和连读；不拼接单词录音，不向句中插入逐词停顿。DJ 标注不参与美式发音生成。实际合成音素与朗读类型随网页内嵌，便于核对。
- 重点词：`data/pep-pronunciation.json` 维护 DJ 书面标注、独立 GA 音素与词义。显式核查 /z/、/θ/、/ð/、/v/ 和 thirteen/thirty 重音；close 按词义选择 /s/ 或 /z/ 的独立录音。dog 使用 GA 的 cot–caught 合流读法，英国 DJ 标注仍保留 /ɒ/。
- 语调：模型先按完整语句和标点生成；Praat PSOLA 再调整最后约 0.5 秒有声音段的音高走向，一般疑问句上升，陈述句及祈使句下降。保留音素时长和辅音，不增加词尾元音。代表句会核对实际音频的句尾基频变化。自动声学检查不等同于人工发音认证。
- 推理：kokoro-onnx 0.6.0，CPU，全精度模型 `kokoro-v1.0.onnx`。
- 转码：FFmpeg / libmp3lame，24 kHz 单声道 MP3，单词 96 kbit/s，句子语调处理后 128 kbit/s。
- 单词按独立词条生成，不额外添加句末标点；例句保留原始标点。保留模型输出的完整词尾，不对音频做截尾裁切，再增加短暂停顿，并做峰值归一化；单词卡试听按标准速度播放，练习语速由用户设置。
- 模型与声音文件的固定发布版本：
  https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1
- 模型来源：https://github.com/hexgrad/kokoro
- 推理实现：https://github.com/thewh1teagle/kokoro-onnx
- 英语发音前端：https://github.com/hexgrad/misaki

许可证见 `licenses/`。本应用分发的是生成的音频，不分发模型。
生成式语音仍可能存在个别词语的读音偏差，可在网页逐词试听。

`tools/generate_us_audio.py` 是可选的音频制作工具（另需 praat-parselmouth==0.4.7）；运行网页无需安装模型或连接语音服务。
它从网页中的真实课程、词条和例句提取原文，保留大小写与标点，为每段录音保存对应原文。缓存标识包含原文、音素、模型、声音和编码参数，避免修改配音后误用旧录音。
生成工具使用的临时缓存应放在仓库以外，不要提交模型、虚拟环境或中间音频。

用户以后手动添加的内容没有匹配录音时，网页如实提示“暂无对应录音”，不使用浏览器 TTS 替代。获准制作的新资源可在制作阶段生成并加入静态录音包。

`tools/ga_intonation.py` 也可一次性更新尚未处理过语调的本版本内嵌音频；它保留独立单词录音，句子调整后以 128 kbit/s 保存。重复执行会跳过，避免再次处理。
