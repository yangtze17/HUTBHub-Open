package com.newoether.agora

import androidx.core.content.FileProvider

/**
 * Dedicated FileProvider subclass so Agora's `${applicationId}.fileprovider` coexists cleanly
 * alongside host HUTBHub's `androidx.core.content.FileProvider` without manifest merger collisions.
 */
class AgoraFileProvider : FileProvider()
