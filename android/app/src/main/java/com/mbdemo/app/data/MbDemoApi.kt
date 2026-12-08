package com.mbdemo.app.data

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.Path

interface MbDemoApi {
    @GET("accounts")
    suspend fun overview(): Overview

    @POST("deposits")
    suspend fun createDeposit(
        @Header("Idempotency-Key") idempotencyKey: String,
        @Body body: CreateDepositRequest,
    ): DepositEnvelope

    @GET("deposits/{id}")
    suspend fun deposit(@Path("id") id: String): DepositEnvelope

    @POST("deposits/{id}/cancel")
    suspend fun cancelDeposit(@Path("id") id: String): DepositEnvelope
}
