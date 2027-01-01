package org.biblecli.keybackup

import com.google.android.gms.auth.blockstore.Blockstore
import com.google.android.gms.auth.blockstore.DeleteBytesRequest
import com.google.android.gms.auth.blockstore.RetrieveBytesRequest
import com.google.android.gms.auth.blockstore.StoreBytesData
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The key to your study in Block Store, which Google Play services brings to the
 * next phone you set up from this one or from its backup. It only goes in the
 * backup when that's locked with this phone's screen lock, so Google can't read it.
 */
class KeyBackupModule : Module() {
  private val store by lazy { Blockstore.getClient(appContext.reactContext ?: throw Exceptions.ReactContextLost()) }

  private fun Promise.failed(e: Exception) = reject("ERR_KEY_BACKUP", e.message, e)

  override fun definition() = ModuleDefinition {
    Name("KeyBackup")

    AsyncFunction("keep") { name: String, key: String, promise: Promise ->
      store.isEndToEndEncryptionAvailable
        .addOnSuccessListener { locked ->
          val data = StoreBytesData.Builder().setKey(name).setBytes(key.toByteArray()).setShouldBackupToCloud(locked).build()
          store.storeBytes(data)
            .addOnSuccessListener { promise.resolve(locked) }
            .addOnFailureListener { promise.failed(it) }
        }
        .addOnFailureListener { promise.failed(it) }
    }

    AsyncFunction("find") { name: String, promise: Promise ->
      store.retrieveBytes(RetrieveBytesRequest.Builder().setKeys(listOf(name)).build())
        .addOnSuccessListener { promise.resolve(it.blockstoreDataMap[name]?.bytes?.decodeToString()) }
        .addOnFailureListener { promise.failed(it) }
    }

    AsyncFunction("forget") { name: String, promise: Promise ->
      store.deleteBytes(DeleteBytesRequest.Builder().setKeys(listOf(name)).build())
        .addOnSuccessListener { promise.resolve(null) }
        .addOnFailureListener { promise.failed(it) }
    }
  }
}
