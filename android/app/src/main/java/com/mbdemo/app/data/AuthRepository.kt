package com.mbdemo.app.data

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthException
import kotlinx.coroutines.tasks.await

interface AuthRepository {
    val isSignedIn: Boolean
    val email: String?
    suspend fun signIn(email: String, password: String): Result<Unit>
    fun signOut()
}

class FirebaseAuthRepository(private val auth: FirebaseAuth) : AuthRepository {
    override val isSignedIn get() = auth.currentUser != null
    override val email get() = auth.currentUser?.email

    override suspend fun signIn(email: String, password: String): Result<Unit> = try {
        auth.signInWithEmailAndPassword(email.trim(), password).await()
        Result.success(Unit)
    } catch (e: FirebaseAuthException) {
        Result.failure(IllegalArgumentException("Email or password is incorrect"))
    } catch (e: Exception) {
        Result.failure(IllegalStateException("Couldn't sign in. Check your connection and try again."))
    }

    override fun signOut() = auth.signOut()
}
