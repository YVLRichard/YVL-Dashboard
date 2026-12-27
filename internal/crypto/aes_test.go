package crypto

import "testing"

func TestVaultRoundTrip(t *testing.T) {
	v := NewVault("super-secret-master-key-12345")
	plain := "my-jellyfin-api-key-98765"

	enc, err := v.Encrypt(plain)
	if err != nil {
		t.Fatalf("encrypt failed: %v", err)
	}
	if !IsEncrypted(enc) || enc == plain {
		t.Fatalf("expected encrypted prefixed string, got %q", enc)
	}

	dec, err := v.Decrypt(enc)
	if err != nil {
		t.Fatalf("decrypt failed: %v", err)
	}
	if dec != plain {
		t.Fatalf("expected %q, got %q", plain, dec)
	}

	// Idempotent encrypt & plaintext passthrough decrypt
	enc2, err := v.Encrypt(enc)
	if err != nil || enc2 != enc {
		t.Fatalf("expected idempotent encrypt")
	}
	pt, err := v.Decrypt("legacy-plain")
	if err != nil || pt != "legacy-plain" {
		t.Fatalf("expected legacy plaintext passthrough")
	}
}

func TestEnvelopeSecurityGuards(t *testing.T) {
	env, err := EncryptEnvelope("test-fmt", 1, []byte(`{"secret":"value"}`), "StrongPassphrase123!")
	if err != nil {
		t.Fatalf("encrypt envelope failed: %v", err)
	}

	// Valid decrypt
	pt, err := DecryptEnvelope(env, "test-fmt", 1, "StrongPassphrase123!")
	if err != nil || string(pt) != `{"secret":"value"}` {
		t.Fatalf("decrypt envelope failed: err=%v pt=%q", err, string(pt))
	}

	// Wrong format rejected
	if _, err := DecryptEnvelope(env, "other-fmt", 1, "StrongPassphrase123!"); err == nil {
		t.Fatalf("expected format mismatch error")
	}

	// DoS KDF memory rejected
	dosEnv := *env
	dosEnv.KDF.Memory = 1024 * 1024 // 1 GiB
	if _, err := DecryptEnvelope(&dosEnv, "test-fmt", 1, "StrongPassphrase123!"); err == nil {
		t.Fatalf("expected KDF bounds error")
	}

	// Invalid nonce length must return error cleanly (no panic)
	badNonce := *env
	badNonce.Nonce = "AAAA"
	if _, err := DecryptEnvelope(&badNonce, "test-fmt", 1, "StrongPassphrase123!"); err == nil {
		t.Fatalf("expected invalid nonce size error")
	}
}
