package com.mbdemo.app.data

/** Either a value or an error the UI can show. Network problems never throw into the UI. */
sealed interface ApiResult<out T> {
    data class Ok<T>(val value: T) : ApiResult<T>
    data class Err(val code: String, val message: String, val httpStatus: Int? = null) : ApiResult<Nothing> {
        val isNetwork: Boolean get() = code == NETWORK
    }

    companion object {
        const val NETWORK = "NETWORK"
    }
}
