export type Article = {
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  readTime: string;
  datePublished: string;
  dateModified: string;
  image: string;
  imageAlt: string;
  featured?: boolean;
  sections: {
    heading: string;
    paragraphs: string[];
    bullets?: string[];
  }[];
  faq: {
    question: string;
    answer: string;
  }[];
};

export const ARTICLES: Article[] = [
  {
    slug: "how-to-get-dog-urine-smell-out-of-artificial-turf",
    title: "How to Get Dog Urine Smell Out of Artificial Turf",
    shortTitle: "How to Get Dog Urine Smell Out of Artificial Turf",
    description:
      "Learn why artificial turf can develop dog urine odor, what homeowners can do between cleanings, and when professional pet odor removal may be needed.",
    category: "Pet Odor",
    readTime: "7 min read",
    datePublished: "2026-09-24",
    dateModified: "2026-09-24",
    image: "/images/gallery/gallery-2.jpg",
    imageAlt:
      "Dog enjoying a freshly cleaned artificial turf lawn in Arizona",
    featured: true,

    sections: [
      {
        heading: "Why artificial turf can develop dog urine odor",
        paragraphs: [
          "Artificial turf does not absorb liquid in the same way natural grass does. Urine can pass through the turf blades and collect in the infill and underlying layers.",
          "When pet waste accumulates over time, simply rinsing the surface may not remove everything responsible for the odor. Arizona's heat can also make an existing odor much more noticeable.",
        ],
      },

      {
        heading: "Start with regular debris removal",
        paragraphs: [
          "Leaves, pet hair, dirt and other debris can accumulate between the turf blades. Removing that material regularly helps keep the turf cleaner and makes it easier for cleaning treatments to reach the areas that need attention.",
        ],
        bullets: [
          "Remove leaves and larger debris regularly.",
          "Pick up solid pet waste promptly.",
          "Keep the turf blades brushed upright.",
          "Pay extra attention to areas your pets use most frequently.",
        ],
      },

      {
        heading: "Rinsing can help, but it may not solve the whole problem",
        paragraphs: [
          "A thorough rinse can help remove surface residue and dilute fresh urine. However, persistent odor can require more than simply putting water on the turf.",
          "If the smell continues after routine rinsing and cleaning, the source may be deeper in the turf system.",
        ],
      },

      {
        heading: "Professional pet odor removal",
        paragraphs: [
          "Professional turf cleaning focuses on more than the visible surface. The goal is to address buildup and odors where they are actually occurring rather than simply covering the smell with fragrance.",
          "At Valley Turf Revival, pet odor removal can be incorporated into a full turf cleaning and revival service based on the condition of the lawn and the homeowner's needs.",
        ],
      },

      {
        heading: "How to keep pet odor under control",
        paragraphs: [
          "Once a turf lawn has been professionally cleaned, regular maintenance can help keep it looking and smelling fresh.",
        ],
        bullets: [
          "Schedule regular turf cleanings.",
          "Remove solid waste as soon as possible.",
          "Rinse heavily used pet areas as needed.",
          "Keep turf blades groomed and brushed.",
          "Address noticeable odors before they become a larger problem.",
        ],
      },

      {
        heading: "When should you call a professional?",
        paragraphs: [
          "If your turf still smells after normal cleaning and rinsing, if your pets use the same areas repeatedly, or if the lawn has gone a long time without a professional cleaning, it may be time for a deeper turf revival.",
          "A professional inspection can help determine what type of cleaning and odor treatment makes sense for the condition of the turf.",
        ],
      },
    ],

    faq: [
      {
        question: "Will regular watering remove dog urine odor?",
        answer:
          "Rinsing can help dilute fresh urine and surface residue, but persistent odor may require a deeper cleaning and odor-treatment process.",
      },
      {
        question: "Why does artificial turf smell worse when it is hot?",
        answer:
          "Heat can make existing odors more noticeable. If odor-causing material has accumulated in the turf system, hot weather can make the problem particularly noticeable.",
      },
      {
        question: "How often should pet turf be professionally cleaned?",
        answer:
          "The appropriate schedule depends on factors such as the number of pets, how frequently the turf is used, and the condition of the lawn. A professional can recommend a maintenance schedule based on those factors.",
      },
    ],
  },

  {
    slug: "how-often-should-artificial-turf-be-cleaned-in-arizona",
    title: "How Often Should Artificial Turf Be Cleaned in Arizona?",
    shortTitle: "How Often Should Artificial Turf Be Cleaned in Arizona?",
    description:
      "Find out how often Arizona homeowners should clean artificial turf and what factors determine the right turf maintenance schedule.",
    category: "Turf Maintenance",
    readTime: "6 min read",
    datePublished: "2026-09-24",
    dateModified: "2026-09-24",
    image: "/images/gallery/gallery-3.jpg",
    imageAlt:
      "Clean artificial turf lawn in the Phoenix Metro Area",
    featured: true,

    sections: [
      {
        heading: "There is no one maintenance schedule for every lawn",
        paragraphs: [
          "How often artificial turf should be cleaned depends on how the lawn is used. A backyard with multiple dogs and heavy foot traffic may need attention more frequently than a lightly used decorative turf area.",
          "Arizona conditions also make regular maintenance particularly important. Dust, debris, heat and frequent outdoor use can all affect the appearance and cleanliness of artificial turf.",
        ],
      },

      {
        heading: "What affects your cleaning frequency?",
        paragraphs: [
          "Several factors should be considered when deciding how often your turf needs professional attention.",
        ],
        bullets: [
          "Number of pets using the turf.",
          "Amount of foot traffic.",
          "Whether children regularly play on the lawn.",
          "Amount of dust and debris around the property.",
          "How much shade or direct sun the turf receives.",
          "Whether the turf has been professionally cleaned before.",
        ],
      },

      {
        heading: "Signs your turf needs a cleaning",
        paragraphs: [
          "You do not necessarily need to wait for a scheduled maintenance date. Your turf can tell you when it needs attention.",
        ],
        bullets: [
          "The blades look flattened or matted.",
          "Dirt and debris are visible throughout the turf.",
          "Pet odor is becoming noticeable.",
          "The turf no longer looks as vibrant as it once did.",
          "High-traffic areas look different from the rest of the lawn.",
          "Leaves, pet hair or other material are accumulating in the infill.",
        ],
      },

      {
        heading: "Why power brushing matters",
        paragraphs: [
          "Regular brushing helps lift and separate turf fibers that become flattened through normal use. It can also help redistribute loose material across the lawn.",
          "Power brushing is often part of a larger turf cleaning and revival process rather than a replacement for cleaning.",
        ],
      },

      {
        heading: "A practical maintenance approach for Phoenix-area homeowners",
        paragraphs: [
          "A good maintenance schedule should reflect the way your particular lawn is used. Some homeowners may benefit from monthly maintenance, while others may prefer every-other-month, quarterly or semi-annual service.",
          "The important thing is consistency. Regular maintenance can help address buildup before the lawn becomes significantly harder to restore.",
        ],
      },

      {
        heading: "Professional turf maintenance in the Phoenix Metro Area",
        paragraphs: [
          "Valley Turf Revival provides artificial turf cleaning and maintenance throughout the Phoenix Metro Area. We can evaluate your lawn and help determine a maintenance approach based on its condition and use.",
        ],
      },
    ],

    faq: [
      {
        question: "Can artificial turf be cleaned too often?",
        answer:
          "Cleaning frequency should be based on the condition and use of the turf. A maintenance schedule can be adjusted based on pets, traffic, debris and other factors.",
      },
      {
        question: "Does Arizona dust affect artificial turf?",
        answer:
          "Dust and outdoor debris can accumulate in artificial turf over time, which is one reason regular cleaning and grooming can be useful.",
      },
      {
        question: "Do I need professional cleaning if my turf still looks green?",
        answer:
          "Appearance is only one consideration. Pet waste, debris and buildup can still accumulate even when turf looks relatively green from a distance.",
      },
    ],
  },

  {
    slug: "phoenix-artificial-turf-maintenance-guide",
    title: "Phoenix Artificial Turf Maintenance Guide",
    shortTitle: "Phoenix Artificial Turf Maintenance Guide",
    description:
      "A practical artificial turf maintenance guide for homeowners throughout the Phoenix Metro Area, including cleaning, brushing, pet care and seasonal considerations.",
    category: "Turf Maintenance",
    readTime: "8 min read",
    datePublished: "2026-09-24",
    dateModified: "2026-09-24",
    image: "/images/gallery/gallery-4.jpg",
    imageAlt:
      "Beautiful artificial turf backyard in the Phoenix Metro Area",
    featured: true,

    sections: [
      {
        heading: "Artificial turf still needs maintenance",
        paragraphs: [
          "Artificial turf eliminates many of the maintenance tasks associated with natural grass, but it is not completely maintenance-free.",
          "Regular cleaning, debris removal and grooming can help keep artificial turf looking better and can help address problems before they become more difficult to correct.",
        ],
      },

      {
        heading: "1. Remove leaves and debris",
        paragraphs: [
          "Leaves, branches, dirt and other outdoor debris can settle between turf blades. Removing debris regularly is one of the simplest ways to keep your lawn looking clean.",
        ],
        bullets: [
          "Use a leaf blower when appropriate.",
          "Remove larger debris by hand.",
          "Pay attention to corners and areas beneath trees.",
          "Check areas where wind tends to collect debris.",
        ],
      },

      {
        heading: "2. Pick up pet waste promptly",
        paragraphs: [
          "Pet owners should remove solid waste as soon as practical. This helps keep the surface cleaner and reduces the amount of material that can build up over time.",
          "If your pets repeatedly use the same part of the yard, that area may require additional attention.",
        ],
      },

      {
        heading: "3. Keep the turf brushed",
        paragraphs: [
          "Turf blades can become flattened through foot traffic, pets, furniture and normal use. Brushing helps lift and separate those fibers.",
          "For larger lawns, professional power brushing can provide a more thorough grooming than occasional household maintenance.",
        ],
      },

      {
        heading: "4. Watch for pet odors",
        paragraphs: [
          "Pet odor is one of the most common concerns artificial turf owners face. If odor is becoming noticeable, address it rather than simply masking it with fragrance.",
          "Persistent odor can indicate buildup below the visible turf surface.",
        ],
      },

      {
        heading: "5. Schedule professional cleaning",
        paragraphs: [
          "Professional cleaning can address the buildup that routine homeowner maintenance may not completely remove.",
          "The appropriate schedule depends on the lawn. Heavy pet use and high traffic generally call for more frequent attention than lightly used turf.",
        ],
      },

      {
        heading: "6. Pay attention during Arizona's hottest months",
        paragraphs: [
          "Phoenix-area homeowners should pay particular attention to their turf during periods of extreme heat. Outdoor areas can see increased use, and odors can become more noticeable when temperatures rise.",
          "Keeping the lawn clean and maintaining it consistently can make it easier to keep looking its best throughout the year.",
        ],
      },

      {
        heading: "A simple turf maintenance checklist",
        paragraphs: [
          "For a quick routine, use this checklist throughout the year:",
        ],
        bullets: [
          "Remove leaves and debris.",
          "Pick up pet waste promptly.",
          "Check high-traffic areas.",
          "Inspect for visible buildup.",
          "Brush flattened turf fibers.",
          "Watch for pet odors.",
          "Schedule professional cleaning when needed.",
        ],
      },

      {
        heading: "Need help maintaining your artificial turf?",
        paragraphs: [
          "Valley Turf Revival provides professional artificial turf cleaning, pet odor removal, power brushing and maintenance services throughout the Phoenix Metro Area.",
          "If you're not sure what your turf needs, request a free quote and we can help determine the appropriate service.",
        ],
      },
    ],

    faq: [
      {
        question: "Is artificial turf maintenance difficult?",
        answer:
          "Routine maintenance is generally straightforward. Regular debris removal, pet-waste cleanup and occasional brushing can help keep the turf looking better between professional cleanings.",
      },
      {
        question: "Does artificial turf need to be power brushed?",
        answer:
          "Power brushing can be useful when turf fibers have become flattened or matted. The appropriate frequency depends on traffic and the condition of the turf.",
      },
      {
        question: "What is the biggest maintenance issue for pet owners?",
        answer:
          "Pet waste and odor are common concerns. Prompt waste removal and regular professional cleaning can help keep pet areas cleaner.",
      },
    ],
  },
];

export function getArticle(slug: string) {
  return ARTICLES.find((article) => article.slug === slug);
}

export function getFeaturedArticles() {
  return ARTICLES.filter((article) => article.featured);
}