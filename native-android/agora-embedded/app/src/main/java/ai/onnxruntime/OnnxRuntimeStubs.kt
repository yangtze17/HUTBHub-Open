package ai.onnxruntime

import java.io.Closeable
import java.nio.FloatBuffer

/**
 * Lightweight shim for optional ONNX Smart Turn v3.2 endpointing.
 * SmartTurnDetector catches Throwable and degrades cleanly to VAD silence timing.
 */
class OrtEnvironment private constructor() {
    fun createSession(modelBytes: ByteArray, options: OrtSession.SessionOptions): OrtSession {
        throw UnsupportedOperationException("ONNX Runtime is not bundled in this build")
    }
    companion object {
        fun getEnvironment(): OrtEnvironment {
            throw UnsupportedOperationException("ONNX Runtime is not bundled in this build")
        }
    }
}

class OnnxValue(val value: Any? = null) : Closeable {
    override fun close() {}
}

class OnnxTensor private constructor() : Closeable {
    override fun close() {}
    companion object {
        fun createTensor(env: OrtEnvironment, data: FloatBuffer, shape: LongArray): OnnxTensor {
            throw UnsupportedOperationException("ONNX Runtime is not bundled in this build")
        }
    }
}

class OrtSession private constructor() : Closeable {
    val inputNames: Set<String> = emptySet()

    class Result : Closeable {
        operator fun get(index: Int): OnnxValue = OnnxValue()
        override fun close() {}
    }

    fun run(inputs: Map<String, OnnxTensor>): Result = Result()

    override fun close() {}

    class SessionOptions : Closeable {
        enum class ExecutionMode { SEQUENTIAL, PARALLEL }
        enum class OptLevel { NO_OPT, BASIC_OPT, EXTENDED_OPT, ALL_OPT }

        fun setExecutionMode(mode: ExecutionMode) {}
        fun setIntraOpNumThreads(threads: Int) {}
        fun setInterOpNumThreads(threads: Int) {}
        fun setOptimizationLevel(level: OptLevel) {}
        override fun close() {}
    }
}
