package io.github.dingdingprojects.hfphone

import java.security.MessageDigest

/** Letters that cannot be taken for one another: no I, L, O or U. */
private const val LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"

fun sha256(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)
fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

/** Six groups of four letters from the first 120 bits of a certificate's SHA-256. The desktop app and the web app show the same. */
fun codeOf(print: ByteArray): List<String> {
    var bits = 0
    var held = 0
    val out = StringBuilder()
    for (b in print.take(15)) {
        held = (held shl 8) or (b.toInt() and 0xff)
        bits += 8
        while (bits >= 5) {
            bits -= 5
            out.append(LETTERS[(held shr bits) and 31])
        }
        held = held and ((1 shl bits) - 1)
    }
    return out.chunked(4)
}
fun codeOf(hexPrint: String): List<String> = codeOf(hexPrint.chunked(2).map { it.toInt(16).toByte() }.toByteArray())
