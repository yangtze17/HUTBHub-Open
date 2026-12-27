package com.k2fsa.sherpa.onnx

import android.content.res.AssetManager

/**
 * Lightweight compile-time shim for optional offline Sherpa-ONNX speech engines when bundled
 * inside HUTBHub without the +40MB prebuilt sherpa-onnx AAR. Cloud STT/TTS and Android native
 * speech services continue to work without limitation.
 */
data class SileroVadModelConfig(
    var model: String = "",
    var threshold: Float = 0.5f,
    var minSilenceDuration: Float = 0.25f,
    var minSpeechDuration: Float = 0.5f,
    var windowSize: Int = 512,
    var maxSpeechDuration: Float = 5.0f,
)

data class VadModelConfig(
    var sileroVadModelConfig: SileroVadModelConfig = SileroVadModelConfig(),
    var sampleRate: Int = 16000,
    var numThreads: Int = 1,
    var provider: String = "cpu",
    var debug: Boolean = false,
)

data class SpeechSegment(
    val start: Int = 0,
    val samples: FloatArray = FloatArray(0),
)

class Vad(
    assetManager: AssetManager? = null,
    config: VadModelConfig = VadModelConfig(),
) {
    fun acceptWaveform(samples: FloatArray) {}
    fun empty(): Boolean = true
    fun front(): SpeechSegment = SpeechSegment()
    fun pop() {}
    fun flush() {}
    fun reset() {}
    fun compute(samples: FloatArray): Float = 0f
    fun release() {}
}

data class OfflineSenseVoiceModelConfig(
    var model: String = "",
    var language: String = "",
    var useInverseTextNormalization: Boolean = true,
)

data class OfflineQwen3AsrModelConfig(
    var convFrontend: String = "",
    var encoder: String = "",
    var decoder: String = "",
    var tokenizer: String = "",
    var maxTotalLen: Int = 1024,
    var maxNewTokens: Int = 384,
    var hotwords: String = "",
)

data class OfflineTransducerModelConfig(
    var encoder: String = "",
    var decoder: String = "",
    var joiner: String = "",
)

data class OfflineModelConfig(
    var transducer: OfflineTransducerModelConfig = OfflineTransducerModelConfig(),
    var senseVoice: OfflineSenseVoiceModelConfig = OfflineSenseVoiceModelConfig(),
    var qwen3Asr: OfflineQwen3AsrModelConfig = OfflineQwen3AsrModelConfig(),
    var tokens: String = "",
    var numThreads: Int = 1,
    var debug: Boolean = false,
    var provider: String = "cpu",
    var modelType: String = "",
)

data class OfflineRecognizerConfig(
    var modelConfig: OfflineModelConfig = OfflineModelConfig(),
)

data class OfflineRecognizerResult(
    val text: String = "",
)

class OfflineStream {
    fun acceptWaveform(samples: FloatArray, sampleRate: Int) {}
    fun release() {}
}

class OfflineRecognizer(
    assetManager: AssetManager? = null,
    config: OfflineRecognizerConfig = OfflineRecognizerConfig(),
) {
    init {
        throw IllegalArgumentException("Offline Sherpa-ONNX speech recognition is not bundled in this build; please use cloud or system speech recognition.")
    }
    fun createStream(): OfflineStream = OfflineStream()
    fun decode(stream: OfflineStream) {}
    fun getResult(stream: OfflineStream): OfflineRecognizerResult = OfflineRecognizerResult()
    fun release() {}
}

data class OfflineTtsKokoroModelConfig(
    var model: String = "",
    var voices: String = "",
    var tokens: String = "",
    var lexicon: String = "",
)

data class OfflineTtsSupertonicModelConfig(
    var durationPredictor: String = "",
    var textEncoder: String = "",
    var vectorEstimator: String = "",
    var vocoder: String = "",
    var ttsJson: String = "",
    var unicodeIndexer: String = "",
    var voiceStyle: String = "",
)

data class OfflineTtsMatchaModelConfig(
    var acousticModel: String = "",
    var vocoder: String = "",
    var lexicon: String = "",
    var tokens: String = "",
)

data class OfflineTtsModelConfig(
    var kokoro: OfflineTtsKokoroModelConfig = OfflineTtsKokoroModelConfig(),
    var supertonic: OfflineTtsSupertonicModelConfig = OfflineTtsSupertonicModelConfig(),
    var matcha: OfflineTtsMatchaModelConfig = OfflineTtsMatchaModelConfig(),
    var numThreads: Int = 1,
    var provider: String = "cpu",
)

data class OfflineTtsConfig(
    var model: OfflineTtsModelConfig = OfflineTtsModelConfig(),
    var ruleFsts: String = "",
    var maxNumSentences: Int = 1,
)

data class GenerationConfig(
    var sid: Int = 0,
    var speed: Float = 1.0f,
    var numSteps: Int = 5,
    var extra: Map<String, String> = emptyMap(),
)

class OfflineTts(
    assetManager: AssetManager? = null,
    config: OfflineTtsConfig = OfflineTtsConfig(),
) {
    init {
        throw IllegalStateException("Offline Sherpa-ONNX TTS is not bundled in this build; please use cloud or system TTS.")
    }
    fun sampleRate(): Int = 24000
    fun numSpeakers(): Int = 1
    fun generateWithConfigAndCallback(
        text: String,
        config: GenerationConfig,
        callback: (FloatArray) -> Int,
    ) {}
    fun generateWithCallback(
        text: String,
        sid: Int,
        speed: Float,
        callback: (FloatArray) -> Int,
    ) {}
    fun release() {}
}
