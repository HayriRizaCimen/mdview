---
title: Agent Raporu
tags: [mdview, test]
date: 2026-12-10
---

# Agent Raporu

Bu dosya **mdview** render motorunun tüm özelliklerini dener. Ayrıntılar için [kurulum](./docs/setup.md#adimlar) ve <https://github.com>.

## Güvenlik Notları

> [!NOTE]
> Markdown içindeki HTML temizlenir.

> [!WARNING]
> `<script>` etiketleri **asla** çalışmaz.

## Tablo

| Paket | Teknoloji | Boyut |
|:------|:---------:|------:|
| desktop | Tauri v2 | ~8 MB |
| vscode-ext | Custom Editor | ~1 MB |

## Görevler

- [x] core paketi
- [ ] desktop uygulaması
- [ ] Chrome eklentisi

## Kod

```ts
export function add(a: number, b: number): number {
  return a + b; // toplam
}
```

```bash
pnpm install && pnpm test
```

```unknownlang
düz metin kalır
```

## Diyagram

```mermaid
flowchart LR
  core --> desktop
  core --> vscode
  core --> chrome
```

## Formül

Satır içi $E = mc^2$ ve blok:

$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
$$

## Resim

![logo](./img/logo.png "Logo")

Dipnot örneği[^1].

[^1]: Dipnot metni.
