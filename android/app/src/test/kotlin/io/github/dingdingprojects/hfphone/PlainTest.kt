package io.github.dingdingprojects.hfphone

import java.io.BufferedReader
import java.io.StringReader
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlainTest {
    private fun good(text: String) = (readLink(text) as Read.Good).origin.url

    @Test fun links() {
        assertEquals("https://192.168.1.20:8443", good(" https://192.168.1.20:8443/#/now "))
        assertEquals("https://192.168.1.20:8443", good("192.168.1.20:8443"))
        assertEquals("https://studio.example.net", good("HTTPS://Studio.Example.net:443/x?y"))
        assertTrue(readLink("https://[fd00::1]:8443") is Read.Good)
        assertEquals("http://127.0.0.1:8080", good("http://127.0.0.1:8080"))
        assertEquals("http://localhost:8080", good("http://localhost:8080/"))
        for (open in listOf("http://192.168.1.20:8080", "http://example.net", "http://127.0.0.1.evil.net", "http://localhost.evil.net")) assertTrue(open, readLink(open) is Read.Open)
        for (bad in listOf("javascript:alert(1)", "file:///etc/hosts", "https://me:secret@home:1", "https://a b", "https://", "ftp://x", "https://x:99999", "intent://x#Intent;end", "https://a\\b")) assertTrue(bad, readLink(bad) is Read.NotALink)
        assertEquals(Read.Nothing, readLink("  "))
    }

    @Test fun onlyItsOwnAddress() {
        val home = (readLink("https://192.168.1.20:8443") as Read.Good).origin
        assertTrue(home.holds("https://192.168.1.20:8443/api/x?y=[z]#w"))
        for (other in listOf("https://192.168.1.20/", "http://192.168.1.20:8443/", "https://192.168.1.200:8443/", "https://192.168.1.20:8443@evil.net/", "https://evil.net/https://192.168.1.20:8443", "about:blank", null)) assertFalse("$other", home.holds(other))
    }

    @Test fun places() {
        assertEquals("#/agents/a1", placeInside("#/agents/a1"))
        for (bad in listOf("https://evil.net", "javascript:1", "#x", "#/a\"b", "#/" + "a".repeat(400), null)) assertNull(placeInside(bad))
    }

    @Test fun code() {
        assertEquals("WERC-8GMR-ZGE1-96QV-YK49-JVXS", codeOf(sha256(ByteArray(0))).joinToString("-"))
        assertEquals(codeOf(sha256(ByteArray(3))), codeOf(hex(sha256(ByteArray(3)))))
    }

    @Test fun searching() {
        val list = listOf("Load it again", "Your web apps", "Lock now", "Look")
        fun f(q: String, regex: Boolean = false) = find(Query(q, regex), list) { it }
        assertEquals(listOf("Lock now", "Look"), f("^(lock|look)", true).items)
        assertEquals(listOf("Your web apps"), f("apps web").items)
        assertEquals(4, f("").items.size)
        assertFalse(f("(", true).valid)
        assertEquals(4, f("(", true).items.size)
        assertEquals(0, f(".*x", true).items.size)
        // A pattern that would try for years ends by itself.
        val from = System.nanoTime()
        find(Query("(a+)+$", true), listOf("a".repeat(60) + "!")) { it }
        assertTrue((System.nanoTime() - from) / 1e9 < 3)
    }

    @Test fun stream() {
        val got = mutableListOf<Event>()
        var alive = 0
        readStream(BufferedReader(StringReader(": hi\n\nevent: alert\nid: 7\ndata: {\"a\":\ndata: 1}\n\nevent: gone\ndata: x\n\ndata: cut")), { alive++ }) { got += it }
        assertEquals(listOf(Event("alert", "7", "{\"a\":\n1}"), Event("gone", "7", "x")), got)
        assertTrue(alive >= 9)
    }

    @Test fun alerts() {
        val a = readAlert("""{"id":"a","at":5,"kind":"ask","tool":"Codex","title":"t","text":"rm\u0007 x","to":"https://evil.net"}""")!!
        assertEquals(AlertKind.ASK, a.kind)
        assertEquals("rm x", a.text)
        assertNull(a.to)
        assertNull(readAlert("""{"id":"a","kind":"other"}"""))
        assertNull(readAlert("nonsense"))
    }

    @Test fun newVersions() {
        fun asset(n: Any, digest: String = "sha256:" + "a".repeat(64), url: String = "https://github.com/x/y") = """{"name":"Material-Hugging-Face-0.1.$n.apk","size":9,"digest":"$digest","browser_download_url":"$url"}"""
        fun page(vararg a: String, draft: Boolean = false) = """{"draft":$draft,"assets":[${a.joinToString(",")},{"name":"other.exe"}]}"""
        assertEquals(12, Update.newest("[${page(asset(11))},${page(asset(12))},${page(asset(99), draft = true)}]", 1000)!!.number / 100)
        assertNull(Update.newest("[${page(asset(10))}]", 1000))
        assertNull(Update.newest("[${page(asset(11, digest = ""))},${page(asset(12, url = "https://evil.net/x"))}]", 1000))
        assertEquals("0.1.10.3", Update.newest("[${page(asset(10))},${page(asset("10.3"))},${page(asset("10.2"))}]", 1000)!!.shown)
    }

    @Test fun words() {
        val both = W("Connect", "連接")
        assertEquals("連接 · Connect", both.one(Lang.BOTH))
        assertEquals("連接", both.one(Lang.YUE))
    }

    @Test fun theNameOfAFile() {
        assertEquals("menu.txt", nameIn("attachment; filename=\"menu.txt\""))
        assertEquals("menu.txt", nameIn("attachment; filename=menu.txt"))
        assertEquals("點心 1+1.txt", nameIn("attachment; filename=\"x.txt\"; filename*=UTF-8''%E9%BB%9E%E5%BF%83%201+1.txt"))
        assertEquals(null, nameIn("inline"))
        assertEquals(null, nameIn(null))
    }
}
