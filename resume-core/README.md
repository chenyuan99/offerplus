# OfferPlus resume core

Rust/WebAssembly DOCX plain-text extraction. It reads only `word/document.xml`, limits compressed input to 5 MB, limits document XML to 8 MB, and rejects text over 20,000 UTF-16 units. It does not render documents, load links, or upload bytes. Review extracted text before saving.

Build the checked-in browser asset from the locked dependencies:

```sh
rustup target add wasm32-unknown-unknown
cargo test --locked --manifest-path resume-core/Cargo.toml
cargo build --locked --release --target wasm32-unknown-unknown --manifest-path resume-core/Cargo.toml
cp resume-core/target/wasm32-unknown-unknown/release/offerplus_resume_core.wasm frontend/src/assets/resume_core.wasm
```

Vite embeds the checked-in binary in a lazy-loaded Web Worker; no separate remote binary request is needed. Alternate content uses a single representation to avoid duplicate Word text boxes. Word headers, footers, embedded images and scanned PDFs are outside the current extraction scope.
