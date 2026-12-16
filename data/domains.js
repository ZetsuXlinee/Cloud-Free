[
  {
    "id": "duckdns",
    "provider": "DuckDNS",
    "kind": "Subdomain",
    "example": "namaku.duckdns.org",
    "description": "Subdomain dinamis gratis dengan API update. Cocok untuk IP rumah yang berubah-ubah.",
    "requirements": "Login dengan akun (Google, GitHub, dll.) untuk mendapatkan token.",
    "notes": "Jika IP dikosongkan, DuckDNS memakai IP pemanggil (IP server).",
    "url": "https://www.duckdns.org/",
    "auto": "duckdns",
    "fields": [
      { "name": "token", "label": "Token DuckDNS", "type": "text", "required": true, "placeholder": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" },
      { "name": "subdomain", "label": "Subdomain (tanpa .duckdns.org)", "type": "text", "required": true, "placeholder": "namaku" },
      { "name": "ip", "label": "IPv4 (opsional)", "type": "text", "required": false, "placeholder": "kosongkan untuk IP pemanggil" }
    ]
  },
  {
    "id": "nipio",
    "provider": "nip.io",
    "kind": "Subdomain dari IP",
    "example": "203-0-113-10.nip.io",
    "description": "Wildcard DNS: IP apa pun langsung jadi domain. Tanpa akun.",
    "requirements": "Tidak ada. Cukup IPv4 server.",
    "notes": "Tidak ada SSL bawaan. Gunakan Let's Encrypt jika perlu HTTPS.",
    "url": "https://nip.io/",
    "auto": "nipio",
    "fields": [
      { "name": "ip", "label": "IPv4 server", "type": "text", "required": true, "placeholder": "203.0.113.10" }
    ]
  },
  {
    "id": "sslipio",
    "provider": "sslip.io",
    "kind": "Subdomain dari IP",
    "example": "203-0-113-10.sslip.io",
    "description": "Mirip nip.io dengan layanan wildcard DNS yang sama. Tanpa akun.",
    "requirements": "Tidak ada. Cukup IPv4 server.",
    "notes": "Alternatif jika nip.io sedang bermasalah.",
    "url": "https://sslip.io/",
    "auto": "sslipio",
    "fields": [
      { "name": "ip", "label": "IPv4 server", "type": "text", "required": true, "placeholder": "203.0.113.10" }
    ]
  },
  {
    "id": "isadev",
    "provider": "is-a.dev",
    "kind": "Subdomain",
    "example": "namaku.is-a.dev",
    "description": "Subdomain gratis untuk developer. Pendaftaran lewat Pull Request ke repo is-a-dev/register.",
    "requirements": "Akun GitHub dengan token (scope public_repo). Email untuk kontak.",
    "notes": "Pendaftaran di-review manual oleh maintainer. Status bisa dilihat dari link PR.",
    "url": "https://www.is-a.dev/",
    "auto": "isadev",
    "fields": [
      { "name": "github_token", "label": "GitHub token (scope public_repo)", "type": "password", "required": true, "placeholder": "ghp_..." },
      { "name": "subdomain", "label": "Subdomain yang diinginkan", "type": "text", "required": true, "placeholder": "namaku" },
      { "name": "email", "label": "Email kontak", "type": "email", "required": true, "placeholder": "kamu@contoh.com" },
      { "name": "cname", "label": "Tujuan CNAME", "type": "text", "required": true, "placeholder": "username.github.io" }
    ]
  },
  {
    "id": "jsorg",
    "provider": "js.org",
    "kind": "Subdomain",
    "example": "namaku.js.org",
    "description": "Subdomain gratis untuk proyek JavaScript dan open source.",
    "requirements": "Akun GitHub. Pendaftaran lewat issue/PR di repo js-org.",
    "notes": "Halaman pendaftaran di GitHub biasanya tidak bisa di-embed penuh.",
    "url": "https://github.com/js-org/js.org",
    "auto": null
  },
  {
    "id": "euorg",
    "provider": "eu.org",
    "kind": "Subdomain",
    "example": "namaku.eu.org",
    "description": "Subdomain gratis untuk individu dan organisasi non-komersial.",
    "requirements": "Akun di NIC eu.org dan pengajuan form.",
    "notes": "Proses pengajuan bisa memakan waktu.",
    "url": "https://nic.eu.org/",
    "auto": null
  },
  {
    "id": "digitalplat",
    "provider": "DigitalPlat (.us.kg)",
    "kind": "Domain",
    "example": "namaku.us.kg",
    "description": "Domain gratis dengan ekstensi .us.kg dan beberapa ekstensi lain dari DigitalPlat.",
    "requirements": "Akun di dashboard DigitalPlat.",
    "notes": "Ekstensi yang tersedia bisa berubah. Cek dashboard.",
    "url": "https://dash.domain.digitalplat.org/",
    "auto": null
  },
  {
    "id": "freedns",
    "provider": "FreeDNS (afraid.org)",
    "kind": "Subdomain",
    "example": "namaku.mooo.com",
    "description": "DNS gratis dengan ratusan domain publik yang bisa dipakai untuk subdomain.",
    "requirements": "Akun di freedns.afraid.org.",
    "notes": "Domain publik dipakai bersama, jadi nama tertentu mungkin sudah diambil.",
    "url": "https://freedns.afraid.org/",
    "auto": null
  },
  {
    "id": "cf-workers",
    "provider": "Cloudflare Workers",
    "kind": "Subdomain",
    "example": "namaku.workers.dev",
    "description": "Subdomain workers.dev gratis untuk Cloudflare Workers.",
    "requirements": "Akun Cloudflare (gratis).",
    "notes": "Subdomain didapat saat pertama kali deploy Worker.",
    "url": "https://workers.cloudflare.com/",
    "auto": null
  },
  {
    "id": "github-pages",
    "provider": "GitHub Pages",
    "kind": "Subdomain",
    "example": "namaku.github.io",
    "description": "Hosting statis gratis dengan subdomain github.io.",
    "requirements": "Akun GitHub dan repo dengan nama username.github.io.",
    "notes": "Custom domain bisa dipasang lewat pengaturan Pages.",
    "url": "https://pages.github.com/",
    "auto": null
  }
]
