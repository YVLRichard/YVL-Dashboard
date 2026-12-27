package crypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
)

const encPrefix = "enc:v1:"

// Vault provides AES-256-GCM encryption at rest for API keys and secrets.
type Vault struct {
	key []byte
}

func NewVault(masterSecret string) *Vault {
	sum := sha256.Sum256([]byte("pulseglass-secrets-v1:" + masterSecret))
	return &Vault{key: sum[:]}
}

// Encrypt encrypts a plaintext string into a prefixed base64 AES-256-GCM token.
// Empty strings are returned as empty strings. Already encrypted strings are returned as-is.
func (v *Vault) Encrypt(plaintext string) (string, error) {
	if plaintext == "" || strings.HasPrefix(plaintext, encPrefix) {
		return plaintext, nil
	}
	block, err := aes.NewCipher(v.key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	sealed := gcm.Seal(nonce, nonce, []byte(plaintext), nil)
	return encPrefix + base64.StdEncoding.EncodeToString(sealed), nil
}

// Decrypt decrypts a prefixed AES-256-GCM string. Plaintext strings without the prefix
// are returned unchanged for backward compatibility.
func (v *Vault) Decrypt(value string) (string, error) {
	if value == "" || !strings.HasPrefix(value, encPrefix) {
		return value, nil
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(value, encPrefix))
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(v.key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(raw) < gcm.NonceSize() {
		return "", errors.New("ciphertext too short")
	}
	nonce, ct := raw[:gcm.NonceSize()], raw[gcm.NonceSize():]
	pt, err := gcm.Open(nil, nonce, ct, nil)
	if err != nil {
		return "", err
	}
	return string(pt), nil
}

// IsEncrypted reports whether a value has the encrypted prefix.
func IsEncrypted(value string) bool {
	return strings.HasPrefix(value, encPrefix)
}
