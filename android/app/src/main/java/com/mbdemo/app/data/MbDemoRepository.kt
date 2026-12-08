package com.mbdemo.app.data

import kotlinx.serialization.json.Json
import retrofit2.HttpException
import java.io.IOException

interface MbDemoRepository {
    suspend fun overview(): ApiResult<Overview>
    suspend fun createDeposit(idempotencyKey: String, request: CreateDepositRequest): ApiResult<DepositDto>
    suspend fun deposit(id: String): ApiResult<DepositDto>
    suspend fun cancelDeposit(id: String): ApiResult<DepositDto>
}

class ApiMbDemoRepository(private val api: MbDemoApi, private val json: Json) : MbDemoRepository {

    override suspend fun overview() = call { api.overview() }

    override suspend fun createDeposit(idempotencyKey: String, request: CreateDepositRequest) =
        call { api.createDeposit(idempotencyKey, request).deposit }

    override suspend fun deposit(id: String) = call { api.deposit(id).deposit }

    override suspend fun cancelDeposit(id: String) = call { api.cancelDeposit(id).deposit }

    private suspend fun <T> call(block: suspend () -> T): ApiResult<T> = try {
        ApiResult.Ok(block())
    } catch (e: HttpException) {
        val body = e.response()?.errorBody()?.string()
        val parsed = body?.let { runCatching { json.decodeFromString<ErrorEnvelope>(it).error }.getOrNull() }
        ApiResult.Err(parsed?.code ?: "HTTP_${e.code()}", parsed?.message ?: "Something went wrong", e.code())
    } catch (e: IOException) {
        ApiResult.Err(ApiResult.NETWORK, "Check your internet connection and try again")
    }
}
