import type { BlockDefinition } from '@rvcms/core';
import type { AdminUiLocale } from './admin-ui-prefs.js';

export const STUDIO_STYLE_SWATCHES: readonly string[] = [
  '#ffffff',
  '#f8fafc',
  '#f6f1e9',
  '#fef3c7',
  '#e0f2fe',
  '#ecfdf5',
  '#111827',
  '#090b10',
  '#0f766e',
  '#2563eb',
  '#c2410c',
  '#7c3aed',
];

function makeTipTapParagraph(text: string) {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text }],
      },
    ],
  };
}

export function buildDefaultBlockData(
  blockDef: BlockDefinition,
  locale: AdminUiLocale,
): Record<string, unknown> {
  const isId = locale === 'id';
  const base: Record<string, unknown> = { blockType: blockDef.type };

  for (const field of blockDef.fields) {
    if (field.defaultValue !== undefined) {
      base[field.name] = field.defaultValue;
    }
  }

  switch (blockDef.type) {
    case 'hero':
      return {
        ...base,
        badge: isId ? 'Baru Dirilis' : 'New Release',
        headline: isId
          ? 'Judul Utama yang Menarik Perhatian'
          : 'A Clear, Memorable Headline',
        subtitle: isId
          ? 'Jelaskan nilai utama bisnis atau produk Anda dalam satu hingga dua kalimat singkat.'
          : 'Explain the core value of your business or product in one or two crisp sentences.',
        ctaLabel: isId ? 'Mulai Sekarang' : 'Get Started',
        ctaUrl: isId ? '/#kontak' : '/#contact',
      };
    case 'features':
      return {
        ...base,
        heading: isId ? 'Keunggulan Utama Kami' : 'Key Capabilities',
        items: isId
          ? [
              {
                title: 'Cepat & Mudah',
                description: 'Proses sederhana tanpa ribet sehingga tim Anda bisa langsung fokus.',
              },
              {
                title: 'Kualitas Terjamin',
                description: 'Dirancang dengan standar tinggi agar hasil selalu konsisten.',
              },
              {
                title: 'Dukungan Responsif',
                description: 'Tim kami siap membantu kapan pun Anda membutuhkan panduan.',
              },
            ]
          : [
              {
                title: 'Fast & Simple',
                description: 'Streamlined workflows so your team can move quickly from day one.',
              },
              {
                title: 'Reliable Quality',
                description: 'Crafted with high standards for consistent results every time.',
              },
              {
                title: 'Responsive Support',
                description: 'Friendly specialists ready to help whenever you need guidance.',
              },
            ],
      };
    case 'stats':
      return {
        ...base,
        heading: isId ? 'Dalam Angka' : 'By The Numbers',
        items: isId
          ? [
              { value: '100+', label: 'Klien Aktif', note: 'Berbagai industri' },
              { value: '99%', label: 'Kepuasan', note: 'Rating pelanggan' },
              { value: '24/7', label: 'Dukungan', note: 'Siap membantu' },
            ]
          : [
              { value: '100+', label: 'Active Clients', note: 'Across industries' },
              { value: '99%', label: 'Satisfaction', note: 'Customer rating' },
              { value: '24/7', label: 'Support', note: 'Always available' },
            ],
      };
    case 'split':
      return {
        ...base,
        eyebrow: isId ? 'Cerita Kami' : 'Spotlight',
        heading: isId
          ? 'Tampilkan Keunggulan dengan Visual'
          : 'Showcase What Matters Most',
        body: isId
          ? 'Gunakan bagian ini untuk menjelaskan detail produk, layanan, atau cerita brand Anda secara ringkas.'
          : 'Use this balanced layout to highlight your product, service, or brand story alongside a visual.',
        imagePosition: 'right',
        ctaLabel: isId ? 'Pelajari Lebih Lanjut' : 'Learn More',
        ctaUrl: isId ? '/#kontak' : '/#contact',
      };
    case 'testimonials':
      return {
        ...base,
        heading: isId ? 'Apa Kata Pelanggan Kami' : 'What Customers Say',
        items: isId
          ? [
              {
                quote: 'Pelayanannya sangat ramah dan hasilnya melebihi ekspektasi kami.',
                author: 'Rina Wijaya',
                role: 'Pemilik Bisnis',
              },
              {
                quote: 'Sangat membantu operasional sehari-hari jadi jauh lebih rapi dan cepat.',
                author: 'Budi Santoso',
                role: 'Manajer Operasional',
              },
            ]
          : [
              {
                quote: 'Friendly team and results that genuinely exceeded our expectations.',
                author: 'Claire Bennett',
                role: 'Founder',
              },
              {
                quote: 'Made our day-to-day workflow noticeably cleaner and faster.',
                author: 'Daniel Park',
                role: 'Operations Lead',
              },
            ],
      };
    case 'richtext':
      return {
        ...base,
        content: makeTipTapParagraph(
          isId
            ? 'Tulis cerita, penjelasan lengkap, atau informasi penting Anda di sini.'
            : 'Write your story, detailed overview, or important notes here.',
        ),
      };
    case 'pricing':
      return {
        ...base,
        heading: isId ? 'Pilihan Paket' : 'Simple Pricing',
        plans: isId
          ? [
              {
                name: 'Dasar',
                price: 'Rp 99K',
                features: 'Fitur inti lengkap\nDukungan email\nCocok untuk mulai',
                ctaLabel: 'Pilih Dasar',
                ctaUrl: '/#kontak',
              },
              {
                name: 'Pro',
                price: 'Rp 249K',
                features: 'Semua fitur Dasar\nPrioritas dukungan\nKapasitas lebih besar',
                ctaLabel: 'Pilih Pro',
                ctaUrl: '/#kontak',
              },
              {
                name: 'Bisnis',
                price: 'Hubungi',
                features: 'Solusi kustom\nPendampingan khusus\nIntegrasi penuh',
                ctaLabel: 'Hubungi Kami',
                ctaUrl: '/#kontak',
              },
            ]
          : [
              {
                name: 'Starter',
                price: '$19/mo',
                features: 'Core features included\nEmail support\nBest for getting started',
                ctaLabel: 'Choose Starter',
                ctaUrl: '/#contact',
              },
              {
                name: 'Pro',
                price: '$49/mo',
                features: 'Everything in Starter\nPriority support\nHigher limits',
                ctaLabel: 'Choose Pro',
                ctaUrl: '/#contact',
              },
              {
                name: 'Enterprise',
                price: 'Custom',
                features: 'Tailored rollout\nDedicated guidance\nCustom integrations',
                ctaLabel: 'Contact Sales',
                ctaUrl: '/#contact',
              },
            ],
      };
    case 'posts':
      return {
        ...base,
        heading: isId ? 'Artikel Terbaru' : 'Latest Articles',
        limit: 3,
      };
    case 'gallery':
      return {
        ...base,
        heading: isId ? 'Galeri' : 'Gallery',
        columns: '3',
        items: [],
      };
    case 'faq':
      return {
        ...base,
        heading: isId ? 'Pertanyaan Umum' : 'Frequently Asked Questions',
        items: isId
          ? [
              {
                question: 'Bagaimana cara memesan atau berkonsultasi?',
                answer: 'Klik tombol hubungi kami dan tim kami akan segera merespons.',
              },
              {
                question: 'Apakah bisa menyesuaikan kebutuhan khusus?',
                answer: 'Tentu, silakan sampaikan kebutuhan Anda agar kami bantu sesuaikan.',
              },
            ]
          : [
              {
                question: 'How do I get started?',
                answer: 'Click the contact button and our team will reply promptly.',
              },
              {
                question: 'Do you support custom requests?',
                answer: 'Yes, share your goals and we will tailor a plan for you.',
              },
            ],
      };
    case 'form':
      return {
        ...base,
        heading: isId ? 'Hubungi Kami' : 'Get in Touch',
        formSlug: 'contact',
      };
    case 'cta':
      return {
        ...base,
        heading: isId ? 'Siap Memulai Bersama Kami?' : 'Ready to Get Started?',
        description: isId
          ? 'Hubungi tim kami sekarang untuk mendapatkan penawaran terbaik.'
          : 'Reach out today and let us help you launch faster.',
        buttonLabel: isId ? 'Hubungi Sekarang' : 'Contact Us',
        buttonUrl: isId ? '/#kontak' : '/#contact',
      };
    default: {
      for (const field of blockDef.fields) {
        if (field.required && base[field.name] === undefined) {
          if (field.type === 'text' || field.type === 'textarea') {
            base[field.name] = field.label ?? field.name;
          } else if (field.type === 'number') {
            base[field.name] = field.min ?? 0;
          } else if (field.type === 'boolean') {
            base[field.name] = false;
          } else if (field.type === 'array') {
            base[field.name] = [];
          } else if (field.type === 'richtext') {
            base[field.name] = makeTipTapParagraph('');
          }
        }
      }
      return base;
    }
  }
}

export function summarizeBlockTitle(
  block: Record<string, unknown>,
  blockDef?: BlockDefinition,
): string {
  const candidates = [
    block.headline,
    block.heading,
    block.title,
    block.eyebrow,
    block.badge,
    block.formSlug,
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return blockDef?.label ?? String(block.blockType ?? 'Section');
}
