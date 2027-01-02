import type {
  BlocksField,
  SchemaCollectionSummary,
  SchemaGlobalSummary,
} from '@rvcms/core';

export type StarterPresetId =
  | 'company-profile'
  | 'saas-product'
  | 'cafe-fnb'
  | 'portfolio-agency';

export type StarterContentLocale = 'id' | 'en';

export interface StarterBlockSpec {
  blockType: string;
  [key: string]: unknown;
}

export interface StarterLocalizedCopy {
  name: string;
  badge: string;
  description: string;
  brandPlaceholder: string;
  tagline: string;
  headerCtaLabel: string;
  headerCtaUrl: string;
  footerText: (brand: string) => string;
  excerpt: (brand: string) => string;
  blocks: (brand: string, tagline: string) => StarterBlockSpec[];
  samplePost: (brand: string) => {
    title: string;
    slug: string;
    excerpt: string;
    paragraphs: string[];
  };
}

export interface StarterPreset {
  id: StarterPresetId;
  recommendedThemeId: string;
  accentColor: string;
  canvasColor: string;
  surfaceColor: string;
  sectionLabels: string[];
  copy: Record<StarterContentLocale, StarterLocalizedCopy>;
}

function makeTipTapDoc(title: string, paragraphs: string[]) {
  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: title }],
      },
      ...paragraphs.map((text) => ({
        type: 'paragraph',
        content: [{ type: 'text', text }],
      })),
    ],
  };
}

export const STARTER_PRESETS: readonly StarterPreset[] = [
  {
    id: 'company-profile',
    recommendedThemeId: 'clean-corporate',
    accentColor: '#2563eb',
    canvasColor: '#f8fafc',
    surfaceColor: '#ffffff',
    sectionLabels: ['Hero', 'Stats', 'Services', 'Testimonials', 'FAQ', 'CTA'],
    copy: {
      id: {
        name: 'Company Profile & Jasa',
        badge: 'Bisnis & Jasa',
        description:
          'Cocok untuk perusahaan, konsultan, kontraktor, klinik, atau penyedia jasa profesional.',
        brandPlaceholder: 'Contoh: Karya Mandiri Digital',
        tagline: 'Mitra strategis terpercaya untuk pertumbuhan bisnis Anda.',
        headerCtaLabel: 'Hubungi Kami',
        headerCtaUrl: '/#kontak',
        footerText: (brand) =>
          `© ${new Date().getFullYear()} ${brand}. Seluruh hak cipta dilindungi.`,
        excerpt: (brand) =>
          `${brand} menghadirkan solusi profesional dengan standar kualitas tinggi dan dukungan responsif.`,
        blocks: (brand, tagline) => [
          {
            blockType: 'hero',
            badge: 'Solusi Profesional',
            headline: `Bangun Kepercayaan Bersama ${brand}`,
            subtitle: tagline,
            ctaLabel: 'Konsultasi Gratis',
            ctaUrl: '#kontak',
          },
          {
            blockType: 'stats',
            heading: 'Rekam Jejak Kami',
            items: [
              { value: '120+', label: 'Klien Aktif', note: 'Berbagai industri nasional' },
              { value: '8 Tahun', label: 'Pengalaman', note: 'Tim bersertifikasi' },
              { value: '98%', label: 'Kepuasan Klien', note: 'Retensi proyek jangka panjang' },
              { value: '24 Jam', label: 'Respon Cepat', note: 'Hari kerja Senin–Sabtu' },
            ],
          },
          {
            blockType: 'features',
            heading: 'Layanan Unggulan',
            items: [
              {
                title: 'Konsultasi & Perencanaan',
                description:
                  'Analisis kebutuhan menyeluruh untuk merancang solusi yang tepat sasaran dan efisien.',
              },
              {
                title: 'Eksekusi Terukur',
                description:
                  'Pengerjaan tepat waktu dengan laporan progres transparan setiap minggu.',
              },
              {
                title: 'Pendampingan Purna Jual',
                description:
                  'Tim dukungan siap membantu operasional dan pengembangan lanjutan bisnis Anda.',
              },
            ],
          },
          {
            blockType: 'testimonials',
            heading: 'Kata Klien Kami',
            items: [
              {
                quote: `${brand} sangat rapi, komunikatif, dan membantu tim kami mencapai target lebih cepat.`,
                author: 'Rina Kusuma',
                role: 'Direktur Operasional, Nusantara Group',
              },
              {
                quote:
                  'Proses kerja yang transparan sejak hari pertama. Sangat direkomendasikan untuk kolaborasi jangka panjang.',
                author: 'Dimas Pratama',
                role: 'Owner, Pratama Logistics',
              },
            ],
          },
          {
            blockType: 'faq',
            heading: 'Pertanyaan Umum',
            items: [
              {
                question: 'Bagaimana cara memulai kerja sama?',
                answer:
                  'Hubungi tim kami melalui tombol konsultasi, ceritakan kebutuhan Anda, dan kami akan menyiapkan proposal singkat dalam 1–2 hari kerja.',
              },
              {
                question: 'Apakah melayani klien di luar kota?',
                answer:
                  'Ya, seluruh proses konsultasi dan koordinasi dapat dilakukan secara daring maupun kunjungan langsung sesuai kesepakatan.',
              },
            ],
          },
          {
            blockType: 'cta',
            heading: `Siap Berkolaborasi dengan ${brand}?`,
            description:
              'Jadwalkan sesi diskusi singkat untuk membahas solusi terbaik bagi kebutuhan perusahaan Anda.',
            buttonLabel: 'Mulai Diskusi',
            buttonUrl: '#kontak',
          },
        ],
        samplePost: (brand) => ({
          title: `Mengenal ${brand} dan Komitmen Layanan Kami`,
          slug: 'mengenal-layanan-kami',
          excerpt: `Sekilas tentang visi, cara kerja, dan nilai utama ${brand} dalam mendampingi setiap klien.`,
          paragraphs: [
            `Selamat datang di website resmi ${brand}. Kami percaya kerja sama terbaik selalu dimulai dari pemahaman yang jelas terhadap kebutuhan bisnis Anda.`,
            'Melalui pendekatan yang terukur dan komunikasi yang terbuka, tim kami siap membantu Anda menyelesaikan proyek secara tepat waktu dan berkelanjutan.',
            'Anda dapat mengubah artikel ini kapan saja melalui menu Artikel di panel admin.',
          ],
        }),
      },
      en: {
        name: 'Company Profile & Services',
        badge: 'Business',
        description:
          'Ideal for agencies, consultancies, contractors, clinics, and B2B service providers.',
        brandPlaceholder: 'e.g. Summit Advisory Group',
        tagline: 'Trusted strategic partner helping modern businesses scale with confidence.',
        headerCtaLabel: 'Contact Us',
        headerCtaUrl: '/#contact',
        footerText: (brand) =>
          `© ${new Date().getFullYear()} ${brand}. All rights reserved.`,
        excerpt: (brand) =>
          `${brand} delivers dependable consulting and execution backed by dedicated specialists.`,
        blocks: (brand, tagline) => [
          {
            blockType: 'hero',
            badge: 'Professional Services',
            headline: `Delivering Reliable Outcomes with ${brand}`,
            subtitle: tagline,
            ctaLabel: 'Book a Consultation',
            ctaUrl: '#contact',
          },
          {
            blockType: 'stats',
            heading: 'Our Track Record',
            items: [
              { value: '120+', label: 'Active Clients', note: 'Across key industries' },
              { value: '8 Years', label: 'Experience', note: 'Senior delivery team' },
              { value: '98%', label: 'Client Satisfaction', note: 'Long-term partnerships' },
              { value: '24h', label: 'Response Time', note: 'Business days' },
            ],
          },
          {
            blockType: 'features',
            heading: 'Core Services',
            items: [
              {
                title: 'Discovery & Strategy',
                description:
                  'Structured assessment to align every initiative with measurable business goals.',
              },
              {
                title: 'Reliable Execution',
                description:
                  'Clear milestones, transparent weekly reporting, and dependable quality assurance.',
              },
              {
                title: 'Ongoing Support',
                description:
                  'Dedicated post-launch guidance to keep operations smooth as you grow.',
              },
            ],
          },
          {
            blockType: 'testimonials',
            heading: 'Trusted by Leaders',
            items: [
              {
                quote: `${brand} brought clarity and speed to our most important operational initiative.`,
                author: 'Claire Bennett',
                role: 'COO, Alder & Pine',
              },
              {
                quote:
                  'Responsive communication and consistently strong execution from day one.',
                author: 'Daniel Hartono',
                role: 'Managing Director, Horizon Trade',
              },
            ],
          },
          {
            blockType: 'faq',
            heading: 'Frequently Asked Questions',
            items: [
              {
                question: 'How do we get started?',
                answer:
                  'Request a consultation, share your goals, and we will prepare a clear roadmap and estimate within 2 business days.',
              },
              {
                question: 'Do you support remote teams?',
                answer:
                  'Yes, we partner smoothly with both local and international teams.',
              },
            ],
          },
          {
            blockType: 'cta',
            heading: `Ready to Work with ${brand}?`,
            description:
              'Schedule a brief introductory call to explore how we can support your next milestone.',
            buttonLabel: 'Schedule a Call',
            buttonUrl: '#contact',
          },
        ],
        samplePost: (brand) => ({
          title: `Introducing ${brand}: Our Approach to Client Success`,
          slug: 'introducing-our-approach',
          excerpt: `A quick look at how ${brand} plans, executes, and supports long-term client partnerships.`,
          paragraphs: [
            `Welcome to ${brand}. Every successful engagement begins with clear goals and transparent communication.`,
            'Edit or replace this sample article anytime from the Posts section inside the admin dashboard.',
          ],
        }),
      },
    },
  },
  {
    id: 'saas-product',
    recommendedThemeId: 'saas-obsidian',
    accentColor: '#38bdf8',
    canvasColor: '#090b10',
    surfaceColor: '#111521',
    sectionLabels: ['Hero', 'Stats', 'Features', 'Pricing', 'Testimonials', 'FAQ', 'CTA'],
    copy: {
      id: {
        name: 'Produk Digital / SaaS / POS',
        badge: 'Produk & Tech',
        description:
          'Lengkap dengan section Fitur Bento, Paket Harga, Testimoni, dan FAQ untuk jualan software/aplikasi.',
        brandPlaceholder: 'Contoh: KasirKilat',
        tagline: 'Satu platform modern untuk mempercepat operasional dan meningkatkan omzet.',
        headerCtaLabel: 'Coba Gratis',
        headerCtaUrl: '/#harga',
        footerText: (brand) =>
          `© ${new Date().getFullYear()} ${brand}. Dibuat untuk tim modern.`,
        excerpt: (brand) =>
          `${brand} membantu tim Anda bekerja lebih cepat, rapi, dan berbasis data real-time.`,
        blocks: (brand, tagline) => [
          {
            blockType: 'hero',
            badge: 'Platform Cloud Modern',
            headline: `Kerja Lebih Cepat & Rapi dengan ${brand}`,
            subtitle: tagline,
            ctaLabel: 'Lihat Paket Harga',
            ctaUrl: '#harga',
          },
          {
            blockType: 'stats',
            heading: 'Skala & Performa',
            items: [
              { value: '99.9%', label: 'Uptime', note: 'Server cloud terpantau 24/7' },
              { value: '10x', label: 'Lebih Cepat', note: 'Otomatisasi tugas rutin' },
              { value: '2.500+', label: 'Pengguna Aktif', note: 'Bisnis & startup' },
              { value: '< 5 mnt', label: 'Setup Awal', note: 'Tanpa instalasi rumit' },
            ],
          },
          {
            blockType: 'features',
            heading: 'Fitur Utama',
            items: [
              {
                title: 'Dashboard Real-Time',
                description:
                  'Pantau performa, transaksi, dan aktivitas tim langsung dari HP maupun laptop.',
              },
              {
                title: 'Otomatisasi Cerdas',
                description:
                  'Hemat waktu dengan laporan otomatis, notifikasi instan, dan alur kerja siap pakai.',
              },
              {
                title: 'Hak Akses Tim Aman',
                description:
                  'Atur peran admin, staf, dan viewer dengan perlindungan keamanan berlapis.',
              },
            ],
          },
          {
            blockType: 'pricing',
            heading: 'Paket Harga Transparan',
            plans: [
              {
                name: 'Starter',
                price: 'Rp 99rb / bln',
                features:
                  'Hingga 3 anggota tim\nDashboard & laporan harian\nDukungan email',
                ctaLabel: 'Pilih Starter',
                ctaUrl: '#daftar',
              },
              {
                name: 'Pro',
                price: 'Rp 249rb / bln',
                features:
                  'Hingga 15 anggota tim\nOtomatisasi & ekspor laporan\nPrioritas dukungan WhatsApp',
                ctaLabel: 'Pilih Pro',
                ctaUrl: '#daftar',
              },
              {
                name: 'Business',
                price: 'Custom',
                features:
                  'Multi-cabang tanpa batas\nIntegrasi API & webhook\nOnboarding khusus',
                ctaLabel: 'Hubungi Sales',
                ctaUrl: '#kontak',
              },
            ],
          },
          {
            blockType: 'testimonials',
            heading: 'Dipercaya Pelaku Usaha',
            items: [
              {
                quote: `Sejak pindah ke ${brand}, laporan harian selesai dalam hitungan detik.`,
                author: 'Budi Santoso',
                role: 'Founder, Kopi Sudut',
              },
              {
                quote:
                  'Tampilannya ringan dan mudah dipahami staf baru tanpa training panjang.',
                author: 'Nadia Putri',
                role: 'Manager, Toko Sentosa',
              },
            ],
          },
          {
            blockType: 'faq',
            heading: 'Pertanyaan yang Sering Ditanyakan',
            items: [
              {
                question: 'Apakah ada masa coba gratis?',
                answer:
                  'Ya, Anda dapat mencoba semua fitur utama selama 14 hari tanpa perlu kartu kredit.',
              },
              {
                question: 'Bisa upgrade paket kapan saja?',
                answer:
                  'Tentu, Anda bisa naik atau turun paket sewaktu-waktu sesuai perkembangan tim.',
              },
            ],
          },
          {
            blockType: 'cta',
            heading: `Mulai Transformasi Digital dengan ${brand}`,
            description:
              'Aktifkan akun Anda hari ini dan rasakan kemudahan mengelola bisnis dari satu layar.',
            buttonLabel: 'Mulai Sekarang',
            buttonUrl: '#harga',
          },
        ],
        samplePost: (brand) => ({
          title: `Cara Memulai dengan ${brand} dalam 5 Menit`,
          slug: 'cara-memulai-cepat',
          excerpt: `Panduan singkat menyiapkan akun, tim, dan alur kerja pertama Anda di ${brand}.`,
          paragraphs: [
            `Terima kasih telah menggunakan ${brand}. Artikel contoh ini bisa Anda ubah menjadi panduan produk, pengumuman fitur, atau studi kasus pelanggan.`,
            'Tambahkan gambar pendukung dan ubah isi teks langsung lewat editor visual di panel admin.',
          ],
        }),
      },
      en: {
        name: 'Digital Product / SaaS / POS',
        badge: 'SaaS & App',
        description:
          'Includes Bento Features, Pricing tiers, Testimonials, and FAQ ready for software launches.',
        brandPlaceholder: 'e.g. Cadence POS',
        tagline: 'One fast, unified platform built to streamline operations and accelerate growth.',
        headerCtaLabel: 'Start Free',
        headerCtaUrl: '/#pricing',
        footerText: (brand) =>
          `© ${new Date().getFullYear()} ${brand}. Built for modern teams.`,
        excerpt: (brand) =>
          `${brand} helps teams move faster with real-time dashboards and effortless automation.`,
        blocks: (brand, tagline) => [
          {
            blockType: 'hero',
            badge: 'Cloud Platform',
            headline: `Ship Faster & Scale Smarter with ${brand}`,
            subtitle: tagline,
            ctaLabel: 'See Pricing',
            ctaUrl: '#pricing',
          },
          {
            blockType: 'stats',
            heading: 'Built for Performance',
            items: [
              { value: '99.9%', label: 'Uptime SLA', note: 'Monitored 24/7' },
              { value: '10x', label: 'Faster Workflows', note: 'Automated reporting' },
              { value: '2,500+', label: 'Active Teams', note: 'Worldwide' },
              { value: '< 5 min', label: 'Quick Setup', note: 'Zero complex install' },
            ],
          },
          {
            blockType: 'features',
            heading: 'Key Capabilities',
            items: [
              {
                title: 'Real-Time Analytics',
                description:
                  'Track sales, activity, and performance live across desktop and mobile.',
              },
              {
                title: 'Smart Automation',
                description:
                  'Eliminate manual work with scheduled reports, alerts, and instant sync.',
              },
              {
                title: 'Role-Based Security',
                description:
                  'Control permissions for admins, editors, and staff with audit logs.',
              },
            ],
          },
          {
            blockType: 'pricing',
            heading: 'Simple, Transparent Pricing',
            plans: [
              {
                name: 'Starter',
                price: '$29 / mo',
                features:
                  'Up to 3 team members\nCore dashboards & reports\nEmail support',
                ctaLabel: 'Choose Starter',
                ctaUrl: '#signup',
              },
              {
                name: 'Pro',
                price: '$79 / mo',
                features:
                  'Up to 15 team members\nAutomation & CSV exports\nPriority chat support',
                ctaLabel: 'Choose Pro',
                ctaUrl: '#signup',
              },
              {
                name: 'Enterprise',
                price: 'Custom',
                features:
                  'Unlimited workspaces\nAPI & webhook integrations\nDedicated onboarding',
                ctaLabel: 'Contact Sales',
                ctaUrl: '#contact',
              },
            ],
          },
          {
            blockType: 'testimonials',
            heading: 'Loved by Growing Teams',
            items: [
              {
                quote: `${brand} turned our messy weekly spreadsheets into a 10-second live view.`,
                author: 'Maya Lin',
                role: 'Founder, Northstar Retail',
              },
              {
                quote:
                  'Fast, intuitive, and easy for new staff to learn on day one.',
                author: 'Raka Wijaya',
                role: 'Ops Lead, Harbor Cafe',
              },
            ],
          },
          {
            blockType: 'faq',
            heading: 'Frequently Asked Questions',
            items: [
              {
                question: 'Is there a free trial?',
                answer: 'Yes — try every core feature free for 14 days, no credit card required.',
              },
              {
                question: 'Can I change plans later?',
                answer: 'Yes, upgrade or downgrade anytime as your team grows.',
              },
            ],
          },
          {
            blockType: 'cta',
            heading: `Launch Faster with ${brand}`,
            description:
              'Get started in minutes and bring your entire workflow into one workspace.',
            buttonLabel: 'Get Started',
            buttonUrl: '#pricing',
          },
        ],
        samplePost: (brand) => ({
          title: `Getting Started with ${brand} in 5 Minutes`,
          slug: 'getting-started-guide',
          excerpt: `A quick walkthrough to launch your first workflow inside ${brand}.`,
          paragraphs: [
            `Welcome to ${brand}. Replace this sample article with product updates, changelogs, or tutorials.`,
            'You can update text and add images directly inside the admin panel.',
          ],
        }),
      },
    },
  },
  {
    id: 'cafe-fnb',
    recommendedThemeId: 'boutique-commerce',
    accentColor: '#9a3412',
    canvasColor: '#faf7f2',
    surfaceColor: '#ffffff',
    sectionLabels: ['Hero', 'Stats', 'Highlights', 'Story', 'Reviews', 'FAQ', 'CTA'],
    copy: {
      id: {
        name: 'Cafe / F&B / Toko Lokal',
        badge: 'Kuliner & Retail',
        description:
          'Nuansa hangat editorial untuk coffee shop, restoran, bakery, skincare, atau butik lokal.',
        brandPlaceholder: 'Contoh: Kopi Senja',
        tagline: 'Racikan harian segar dari bahan pilihan terbaik untuk setiap momen spesial.',
        headerCtaLabel: 'Pesan Sekarang',
        headerCtaUrl: '/#pesan',
        footerText: (brand) =>
          `© ${new Date().getFullYear()} ${brand}. Buka setiap hari 08.00 – 22.00.`,
        excerpt: (brand) =>
          `Temukan menu favorit, cerita di balik ${brand}, dan reservasi meja dengan mudah.`,
        blocks: (brand, tagline) => [
          {
            blockType: 'hero',
            badge: 'Segar Setiap Hari',
            headline: `Hangatkan Hari Anda di ${brand}`,
            subtitle: tagline,
            ctaLabel: 'Lihat Menu Favorit',
            ctaUrl: '#menu',
          },
          {
            blockType: 'stats',
            heading: 'Sekilas Tentang Kami',
            items: [
              { value: '4.9 ★', label: 'Rating Pelanggan', note: 'Lebih dari 800 ulasan' },
              { value: '30+', label: 'Menu Pilihan', note: 'Diseduh & dibuat segar' },
              { value: '08–22', label: 'Jam Buka', note: 'Setiap hari' },
              { value: '3', label: 'Lokasi Outlet', note: 'Siap dine-in & takeaway' },
            ],
          },
          {
            blockType: 'features',
            heading: 'Menu & Keunggulan Favorit',
            items: [
              {
                title: 'Signature House Blend',
                description:
                  'Biji kopi lokal pilihan dengan karakter karamel hangat dan aroma floral.',
              },
              {
                title: 'Artisan Pastry Harian',
                description:
                  'Dipanggang setiap pagi dengan mentega berkualitas tanpa bahan pengawet.',
              },
              {
                title: 'Ruang Nyaman & Wi-Fi Cepat',
                description:
                  'Cocok untuk bekerja santai, diskusi tim kecil, maupun kumpul akhir pekan.',
              },
            ],
          },
          {
            blockType: 'split',
            eyebrow: 'Cerita Kami',
            heading: `Bahan Lokal Terbaik, Disajikan dengan Hati`,
            body: `${brand} bekerja sama langsung dengan petani dan pengrajin lokal untuk menjaga rasa autentik di setiap sajian.`,
            imagePosition: 'right',
            ctaLabel: 'Reservasi / Pesan',
            ctaUrl: '#pesan',
          },
          {
            blockType: 'testimonials',
            heading: 'Cerita Pengunjung',
            items: [
              {
                quote: `Tempat favorit untuk kerja pagi. Kopi di ${brand} selalu konsisten enaknya!`,
                author: 'Sari Wulandari',
                role: 'Pelanggan Tetap',
              },
              {
                quote:
                  'Suasana hangat, pelayanan ramah, dan pastry-nya selalu habis kalau datang sore.',
                author: 'Andi Nugroho',
                role: 'Local Guide',
              },
            ],
          },
          {
            blockType: 'faq',
            heading: 'Info Praktis',
            items: [
              {
                question: 'Apakah menerima pesanan katering / acara?',
                answer:
                  'Tentu, silakan hubungi kami minimal H-2 untuk paket coffee box, snack box, atau hampers.',
              },
              {
                question: 'Apakah tersedia area parkir?',
                answer: 'Ya, area parkir motor dan mobil tersedia langsung di depan outlet.',
              },
            ],
          },
          {
            blockType: 'cta',
            heading: `Kunjungi ${brand} Hari Ini`,
            description:
              'Pesan untuk acara spesial atau reservasi meja favorit Anda sekarang juga.',
            buttonLabel: 'Hubungi via WhatsApp',
            buttonUrl: '#pesan',
          },
        ],
        samplePost: (brand) => ({
          title: `Cerita di Balik Menu Andalan ${brand}`,
          slug: 'cerita-menu-andalan',
          excerpt: `Mengintip proses pemilihan bahan baku segar setiap pagi di ${brand}.`,
          paragraphs: [
            `Setiap sajian di ${brand} dibuat dalam jumlah terbatas agar kesegaran dan rasanya selalu terjaga.`,
            'Ganti teks dan tambahkan foto produk terbaik Anda melalui Galeri Media.',
          ],
        }),
      },
      en: {
        name: 'Cafe / F&B / Local Store',
        badge: 'Retail & F&B',
        description:
          'Warm editorial look for coffee shops, restaurants, bakeries, boutiques, and local brands.',
        brandPlaceholder: 'e.g. Hearth & Bean',
        tagline: 'Handcrafted daily using locally sourced ingredients for every moment.',
        headerCtaLabel: 'Order Now',
        headerCtaUrl: '/#order',
        footerText: (brand) =>
          `© ${new Date().getFullYear()} ${brand}. Open daily 08:00 – 22:00.`,
        excerpt: (brand) =>
          `Explore signature favorites, our story at ${brand}, and book a table effortlessly.`,
        blocks: (brand, tagline) => [
          {
            blockType: 'hero',
            badge: 'Fresh Daily',
            headline: `Crafted Warmly at ${brand}`,
            subtitle: tagline,
            ctaLabel: 'Explore Favorites',
            ctaUrl: '#menu',
          },
          {
            blockType: 'stats',
            heading: 'At a Glance',
            items: [
              { value: '4.9 ★', label: 'Guest Rating', note: '800+ reviews' },
              { value: '30+', label: 'Menu Items', note: 'Made fresh daily' },
              { value: '08–22', label: 'Opening Hours', note: 'Every day' },
              { value: '3', label: 'Locations', note: 'Dine-in & takeaway' },
            ],
          },
          {
            blockType: 'features',
            heading: 'House Favorites',
            items: [
              {
                title: 'Signature Roast',
                description:
                  'Small-batch beans with rich caramel notes and a smooth finish.',
              },
              {
                title: 'Daily Artisan Pastry',
                description: 'Baked fresh every morning with cultured butter.',
              },
              {
                title: 'Warm Gathering Space',
                description: 'Ideal for morning work, catch-ups, and weekend brunch.',
              },
            ],
          },
          {
            blockType: 'split',
            eyebrow: 'Our Story',
            heading: 'Thoughtfully Sourced, Carefully Served',
            body: `${brand} partners directly with local growers and makers to bring honest flavor to every table.`,
            imagePosition: 'right',
            ctaLabel: 'Reserve a Table',
            ctaUrl: '#order',
          },
          {
            blockType: 'testimonials',
            heading: 'Guest Reviews',
            items: [
              {
                quote: `My favorite morning ritual. ${brand} nails the coffee and atmosphere every time.`,
                author: 'Hannah Kim',
                role: 'Regular Guest',
              },
              {
                quote: 'Friendly staff, warm interiors, and pastries worth waking up early for.',
                author: 'Leo Pratama',
                role: 'Local Guide',
              },
            ],
          },
          {
            blockType: 'faq',
            heading: 'Good to Know',
            items: [
              {
                question: 'Do you cater events?',
                answer: 'Yes — reach out at least 48 hours ahead for coffee boxes and pastry trays.',
              },
              {
                question: 'Is parking available?',
                answer: 'Yes, free guest parking is available right out front.',
              },
            ],
          },
          {
            blockType: 'cta',
            heading: `Visit ${brand} Today`,
            description: 'Order ahead for events or reserve your favorite corner table.',
            buttonLabel: 'Order / Contact',
            buttonUrl: '#order',
          },
        ],
        samplePost: (brand) => ({
          title: `Behind the Menu at ${brand}`,
          slug: 'behind-the-menu',
          excerpt: `How ${brand} sources seasonal ingredients and prepares favorites every morning.`,
          paragraphs: [
            `Every item at ${brand} is made in small batches for peak freshness.`,
            'Swap in your own photos via Media Library anytime.',
          ],
        }),
      },
    },
  },
  {
    id: 'portfolio-agency',
    recommendedThemeId: 'swiss-studio',
    accentColor: '#dc2626',
    canvasColor: '#f5f5f4',
    surfaceColor: '#ffffff',
    sectionLabels: ['Hero', 'Stats', 'Capabilities', 'Packages', 'Clients', 'CTA'],
    copy: {
      id: {
        name: 'Portfolio & Studio Kreatif',
        badge: 'Kreatif & Studio',
        description:
          'Gaya Swiss grid tegas dan berkarakter untuk designer, fotografer, arsitek, atau agency kreatif.',
        brandPlaceholder: 'Contoh: Studio Titik',
        tagline: 'Merancang identitas visual, website, dan pengalaman digital yang berkesan.',
        headerCtaLabel: 'Mulai Proyek',
        headerCtaUrl: '/#proyek',
        footerText: (brand) =>
          `© ${new Date().getFullYear()} ${brand} — Creative Studio.`,
        excerpt: (brand) =>
          `${brand} membantu brand tampil menonjol lewat desain tajam dan strategi digital.`,
        blocks: (brand, tagline) => [
          {
            blockType: 'hero',
            badge: 'Studio Kreatif',
            headline: `Karya Tajam & Berkarakter dari ${brand}`,
            subtitle: tagline,
            ctaLabel: 'Lihat Paket Kolaborasi',
            ctaUrl: '#paket',
          },
          {
            blockType: 'stats',
            heading: 'Dampak Karya',
            items: [
              { value: '60+', label: 'Proyek Selesai', note: 'Brand lokal & global' },
              { value: '14', label: 'Penghargaan', note: 'Desain & digital' },
              { value: '4–6 mgg', label: 'Rata-rata Timeline', note: 'Terstruktur & tepat waktu' },
              { value: '100%', label: 'Custom Design', note: 'Tanpa template generik' },
            ],
          },
          {
            blockType: 'features',
            heading: 'Keahlian Kami',
            items: [
              {
                title: 'Brand Identity',
                description:
                  'Logo, sistem warna, tipografi, dan panduan brand yang konsisten di semua media.',
              },
              {
                title: 'Web Design & Build',
                description:
                  'Website cepat, responsif, dan mudah Anda kelola sendiri tanpa bergantung developer.',
              },
              {
                title: 'Creative Direction',
                description:
                  'Konsep visual kampanye, fotografi produk, dan konten peluncuran yang memikat.',
              },
            ],
          },
          {
            blockType: 'pricing',
            heading: 'Paket Kolaborasi',
            plans: [
              {
                name: 'Brand Sprint',
                price: 'Rp 7,5 jt',
                features: 'Identitas visual inti\nPanduan warna & font\nRevisi terarah',
                ctaLabel: 'Diskusikan',
                ctaUrl: '#proyek',
              },
              {
                name: 'Full Website',
                price: 'Rp 15 jt',
                features: 'Desain UI custom\nSetup CMS lengkap\nOptimasi mobile & SEO',
                ctaLabel: 'Mulai Proyek',
                ctaUrl: '#proyek',
              },
              {
                name: 'Retainer',
                price: 'Custom',
                features: 'Dukungan desain bulanan\nKampanye & landing baru\nPrioritas pengerjaan',
                ctaLabel: 'Hubungi Studio',
                ctaUrl: '#proyek',
              },
            ],
          },
          {
            blockType: 'testimonials',
            heading: 'Testimoni Klien',
            items: [
              {
                quote: `${brand} berhasil menerjemahkan karakter brand kami menjadi website yang langsung meningkatkan konversi.`,
                author: 'Tama Wijaya',
                role: 'Founder, Arkana Goods',
              },
              {
                quote: 'Proses kreatif yang terstruktur dan hasil akhir yang melampaui ekspektasi.',
                author: 'Vina Larasati',
                role: 'Brand Lead, Lumina',
              },
            ],
          },
          {
            blockType: 'cta',
            heading: `Punya Ide Proyek Bersama ${brand}?`,
            description:
              'Ceritakan target brand Anda — kami siap mengubahnya menjadi karya digital yang kuat.',
            buttonLabel: 'Kirim Brief',
            buttonUrl: '#proyek',
          },
        ],
        samplePost: (brand) => ({
          title: `Studi Kasus: Transformasi Digital Bersama ${brand}`,
          slug: 'studi-kasus-transformasi',
          excerpt: `Bagaimana ${brand} menyusun identitas visual dan pengalaman web modern dari nol.`,
          paragraphs: [
            `Setiap proyek di ${brand} selalu diawali dengan riset singkat agar desain tidak hanya menarik secara visual, tetapi juga efektif bagi bisnis.`,
            'Ganti artikel ini dengan portofolio proyek nyata Anda langsung dari menu Artikel.',
          ],
        }),
      },
      en: {
        name: 'Portfolio & Creative Studio',
        badge: 'Creative',
        description:
          'Bold Swiss grid styling for designers, photographers, architects, and creative agencies.',
        brandPlaceholder: 'e.g. Studio Grid',
        tagline: 'Crafting distinctive brand identities, websites, and digital experiences.',
        headerCtaLabel: 'Start a Project',
        headerCtaUrl: '/#project',
        footerText: (brand) =>
          `© ${new Date().getFullYear()} ${brand} — Creative Studio.`,
        excerpt: (brand) =>
          `${brand} helps ambitious brands stand out with sharp design and crisp engineering.`,
        blocks: (brand, tagline) => [
          {
            blockType: 'hero',
            badge: 'Creative Studio',
            headline: `Bold Design Systems Built by ${brand}`,
            subtitle: tagline,
            ctaLabel: 'View Packages',
            ctaUrl: '#packages',
          },
          {
            blockType: 'stats',
            heading: 'Selected Impact',
            items: [
              { value: '60+', label: 'Launched Projects', note: 'Global & local brands' },
              { value: '14', label: 'Awards', note: 'Design & craft' },
              { value: '4–6 wk', label: 'Avg. Timeline', note: 'Predictable sprints' },
              { value: '100%', label: 'Bespoke', note: 'Tailored to your brand' },
            ],
          },
          {
            blockType: 'features',
            heading: 'Capabilities',
            items: [
              {
                title: 'Brand Identity',
                description:
                  'Logos, typography, color systems, and guidelines built for lasting clarity.',
              },
              {
                title: 'Web Design & Build',
                description:
                  'Fast, responsive websites your team can edit without touching code.',
              },
              {
                title: 'Creative Direction',
                description:
                  'Campaign concepts, art direction, and launch visuals that convert.',
              },
            ],
          },
          {
            blockType: 'pricing',
            heading: 'Collaboration Packages',
            plans: [
              {
                name: 'Brand Sprint',
                price: '$2,500',
                features: 'Core visual identity\nColor & typography system\nFocused revisions',
                ctaLabel: 'Inquire',
                ctaUrl: '#project',
              },
              {
                name: 'Full Website',
                price: '$5,500',
                features: 'Bespoke UI design\nFull CMS setup\nMobile & SEO tuned',
                ctaLabel: 'Book Slot',
                ctaUrl: '#project',
              },
              {
                name: 'Retainer',
                price: 'Custom',
                features: 'Monthly design partner\nNew pages & campaigns\nPriority turnaround',
                ctaLabel: 'Talk to Us',
                ctaUrl: '#project',
              },
            ],
          },
          {
            blockType: 'testimonials',
            heading: 'Client Feedback',
            items: [
              {
                quote: `${brand} gave our product a sharp, unmistakable identity that lifted conversions immediately.`,
                author: 'Evan Mercer',
                role: 'Founder, Arkana Goods',
              },
              {
                quote: 'Structured process, fearless taste, and seamless handoff.',
                author: 'Lina Siregar',
                role: 'Head of Brand, Lumina',
              },
            ],
          },
          {
            blockType: 'cta',
            heading: `Start Something Bold with ${brand}`,
            description: 'Share your brief and let us turn it into a standout digital launch.',
            buttonLabel: 'Send a Brief',
            buttonUrl: '#project',
          },
        ],
        samplePost: (brand) => ({
          title: `Case Study: Brand & Web Redesign by ${brand}`,
          slug: 'case-study-redesign',
          excerpt: `How ${brand} pairs crisp typography with fast, manageable CMS architecture.`,
          paragraphs: [
            `Every engagement at ${brand} starts with clarity on positioning and audience.`,
            'Swap this sample with your own project showcase inside Posts.',
          ],
        }),
      },
    },
  },
];

export function findBlocksField(
  collection: SchemaCollectionSummary,
): BlocksField | null {
  const preferred = collection.fields.find(
    (f): f is BlocksField => f.type === 'blocks' && f.name === 'sections',
  );
  if (preferred) return preferred;
  return (
    collection.fields.find((f): f is BlocksField => f.type === 'blocks') ?? null
  );
}

export function buildStarterPagePayload(params: {
  preset: StarterPreset;
  businessName: string;
  tagline?: string;
  contentLocale: StarterContentLocale;
  pageCollection: SchemaCollectionSummary;
  slug?: string;
  status?: 'draft' | 'published';
}): Record<string, unknown> {
  const { preset, contentLocale, pageCollection } = params;
  const copy = preset.copy[contentLocale];
  const brand = params.businessName.trim() || copy.brandPlaceholder.replace(/^(Contoh:|e\.g\.)\s*/i, '');
  const tagline = params.tagline?.trim() || copy.tagline;

  const fieldNames = new Set(pageCollection.fields.map((f) => f.name));
  const payload: Record<string, unknown> = {};

  if (fieldNames.has('title')) {
    payload.title = contentLocale === 'id' ? `Beranda — ${brand}` : `Home — ${brand}`;
  }
  if (fieldNames.has('slug')) {
    payload.slug = params.slug ?? 'home';
  }
  if (fieldNames.has('excerpt')) {
    payload.excerpt = copy.excerpt(brand);
  }
  if (fieldNames.has('themeOverride')) {
    payload.themeOverride = preset.recommendedThemeId;
  }

  const blocksField = findBlocksField(pageCollection);
  if (blocksField) {
    const allowedBlockTypes = new Set(blocksField.blocks.map((b) => b.type));
    const filteredBlocks = copy
      .blocks(brand, tagline)
      .filter((blk) => allowedBlockTypes.has(blk.blockType));
    payload[blocksField.name] = filteredBlocks;
  }

  if (pageCollection.drafts) {
    payload.status = params.status ?? 'published';
  }

  return payload;
}

export function buildStarterPostPayload(params: {
  preset: StarterPreset;
  businessName: string;
  contentLocale: StarterContentLocale;
  postCollection: SchemaCollectionSummary;
  slugSuffix?: string;
}): Record<string, unknown> {
  const { preset, contentLocale, postCollection } = params;
  const copy = preset.copy[contentLocale];
  const brand = params.businessName.trim() || copy.brandPlaceholder.replace(/^(Contoh:|e\.g\.)\s*/i, '');
  const sample = copy.samplePost(brand);

  const fieldNames = new Set(postCollection.fields.map((f) => f.name));
  const payload: Record<string, unknown> = {};

  if (fieldNames.has('title')) {
    payload.title = sample.title;
  }
  if (fieldNames.has('slug')) {
    payload.slug = params.slugSuffix
      ? `${sample.slug}-${params.slugSuffix}`
      : sample.slug;
  }
  if (fieldNames.has('excerpt')) {
    payload.excerpt = sample.excerpt;
  }
  if (fieldNames.has('content')) {
    payload.content = makeTipTapDoc(sample.title, sample.paragraphs);
  }
  if (postCollection.drafts) {
    payload.status = 'published';
  }

  return payload;
}

export function buildStarterGlobalPayload(params: {
  preset: StarterPreset;
  businessName: string;
  tagline?: string;
  contentLocale: StarterContentLocale;
  globalConfig: SchemaGlobalSummary;
}): Record<string, unknown> {
  const { preset, contentLocale, globalConfig } = params;
  const copy = preset.copy[contentLocale];
  const brand = params.businessName.trim() || copy.brandPlaceholder.replace(/^(Contoh:|e\.g\.)\s*/i, '');
  const tagline = params.tagline?.trim() || copy.tagline;

  const fieldNames = new Set(globalConfig.fields.map((f) => f.name));
  const payload: Record<string, unknown> = {};

  if (fieldNames.has('siteName')) payload.siteName = brand;
  if (fieldNames.has('tagline')) payload.tagline = tagline;
  if (fieldNames.has('homePageSlug')) payload.homePageSlug = 'home';
  if (fieldNames.has('headerCtaLabel')) payload.headerCtaLabel = copy.headerCtaLabel;
  if (fieldNames.has('headerCtaUrl')) payload.headerCtaUrl = copy.headerCtaUrl;
  if (fieldNames.has('footerText')) payload.footerText = copy.footerText(brand);

  return payload;
}
