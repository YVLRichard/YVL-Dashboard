package crypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"time"

	"golang.org/x/crypto/argon2"
)

const (
	EnvelopeMinPassLen = 8

	defaultArgonTime    uint32 = 3
	defaultArgonMemory  uint32 = 64 * 1024 // 64 MiB
	defaultArgonThreads uint8  = 4
	defaultArgonKeyLen  uint32 = 32
)

type KDFParams struct {
	Name    string `json:"name"`
	Salt    string `json:"salt"`
	Time    uint32 `json:"time"`
	Memory  uint32 `json:"memory"`
	Threads uint8  `json:"threads"`
}

// EncryptedEnvelope is the canonical portable Argon2id + AES-256-GCM envelope
// used for both full encrypted backups and portable integration exports.
type EncryptedEnvelope struct {
	Format     string    `json:"format"`
	Version    int       `json:"version"`
	CreatedAt  string    `json:"created_at"`
	KDF        KDFParams `json:"kdf"`
	Cipher     string    `json:"cipher"`
	Nonce      string    `json:"nonce"`
	Ciphertext string    `json:"ciphertext"`
}

// EncryptEnvelope encrypts plaintext with Argon2id + AES-256-GCM and binds format/version via AAD.
func EncryptEnvelope(format string, version int, plaintext []byte, passphrase string) (*EncryptedEnvelope, error) {
	if len(passphrase) < EnvelopeMinPassLen {
		return nil, fmt.Errorf("la phrase de passe doit contenir au moins %d caractères", EnvelopeMinPassLen)
	}
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}

	key := argon2.IDKey([]byte(passphrase), salt, defaultArgonTime, defaultArgonMemory, defaultArgonThreads, defaultArgonKeyLen)
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}

	aad := []byte(fmt.Sprintf("%s:v%d", format, version))
	ciphertext := gcm.Seal(nil, nonce, plaintext, aad)

	return &EncryptedEnvelope{
		Format:    format,
		Version:   version,
		CreatedAt: time.Now().UTC().Format(time.RFC3339),
		KDF: KDFParams{
			Name:    "argon2id",
			Salt:    base64.StdEncoding.EncodeToString(salt),
			Time:    defaultArgonTime,
			Memory:  defaultArgonMemory,
			Threads: defaultArgonThreads,
		},
		Cipher:     "aes-256-gcm",
		Nonce:      base64.StdEncoding.EncodeToString(nonce),
		Ciphertext: base64.StdEncoding.EncodeToString(ciphertext),
	}, nil
}

// DecryptEnvelope validates KDF bounds (DoS protection), nonce size, format, version,
// and decrypts the AES-256-GCM envelope.
func DecryptEnvelope(env *EncryptedEnvelope, expectedFormat string, expectedVersion int, passphrase string) ([]byte, error) {
	if env == nil || env.Format != expectedFormat {
		return nil, errors.New("format de fichier chiffré invalide")
	}
	if env.Version != expectedVersion {
		return nil, fmt.Errorf("version non supportée (%d)", env.Version)
	}
	if env.KDF.Name != "argon2id" || env.Cipher != "aes-256-gcm" {
		return nil, errors.New("algorithme de chiffrement non supporté")
	}
	// Guard KDF parameters against CPU/memory DoS from crafted payloads
	if env.KDF.Time < 1 || env.KDF.Time > 10 ||
		env.KDF.Memory < 8*1024 || env.KDF.Memory > 256*1024 ||
		env.KDF.Threads < 1 || env.KDF.Threads > 16 {
		return nil, errors.New("paramètres KDF hors limites")
	}

	salt, err := base64.StdEncoding.DecodeString(env.KDF.Salt)
	if err != nil || len(salt) < 16 {
		return nil, errors.New("sel cryptographique invalide")
	}
	nonce, err := base64.StdEncoding.DecodeString(env.Nonce)
	if err != nil {
		return nil, errors.New("nonce invalide")
	}
	ciphertext, err := base64.StdEncoding.DecodeString(env.Ciphertext)
	if err != nil || len(ciphertext) == 0 {
		return nil, errors.New("données chiffrées invalides")
	}

	key := argon2.IDKey([]byte(passphrase), salt, env.KDF.Time, env.KDF.Memory, env.KDF.Threads, defaultArgonKeyLen)
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(nonce) != gcm.NonceSize() {
		return nil, errors.New("taille de nonce invalide")
	}

	aad := []byte(fmt.Sprintf("%s:v%d", env.Format, env.Version))
	plaintext, err := gcm.Open(nil, nonce, ciphertext, aad)
	if err != nil {
		return nil, errors.New("mot de passe incorrect ou fichier corrompu")
	}
	return plaintext, nil
}
