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
    links?: { href: string; label: string }[];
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
    title: "Artificial Turf Maintenance in Phoenix: A Homeowner's Guide",
    shortTitle: "Phoenix Artificial Turf Maintenance Guide",
    description:
      "How to maintain artificial turf in Phoenix: a season-by-season schedule, what to do yourself, what to avoid, and when synthetic turf needs a deep cleaning.",
    category: "Turf Maintenance",
    readTime: "8 min read",
    datePublished: "2026-09-24",
    dateModified: "2026-12-23",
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
        heading: "Artificial turf maintenance by season",
        paragraphs: [
          "Arizona turf doesn't have a growing season, but it does have a dirty season or two. Here's what to watch for through the year:",
        ],
        bullets: [
          "Spring: pollen and wind-blown dust settle between the blades. Rinse and brush more often.",
          "Early summer: heat makes pet odor stronger. Rinse pet areas often and deal with smells early.",
          "Monsoon season, mid-June through September: clear leaves and mud after storms and check that water is draining.",
          "Fall: falling leaves and seed pods collect along walls and under trees. This is a good time for a deep clean before holiday guests.",
          "Winter: turf dries slower in the shade, so keep debris off it and brush flat spots.",
        ],
      },

      {
        heading: "Routine maintenance vs. deep cleaning",
        paragraphs: [
          "Routine maintenance is what you do at home: clearing leaves, picking up after pets, rinsing and light brushing. It keeps the surface in good shape.",
          "A deep cleaning reaches what routine care can't. It washes off stuck messes, rinses and treats the infill where odor starts, power brushes the whole lawn and checks whether the infill needs topping up. Most yards need both, just not at the same pace.",
        ],
      },

      {
        heading: "What to avoid",
        paragraphs: ["A few habits do more harm than good on synthetic turf:"],
        bullets: [
          "Stiff metal brushes or rakes, which can fray the blades.",
          "Bleach and harsh household cleaners.",
          "Fragrance sprays used in place of cleaning.",
          "Hot grills, fire pits or coals on or right beside the turf.",
          "Holding a pressure washer close to the turf, which can push out infill.",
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
        links: [
          { href: "/service-areas/phoenix", label: "Turf cleaning company in Phoenix" },
          { href: "/services/turf-cleaning", label: "What our turf cleaning service includes" },
          { href: "/turf-care-guide/how-often-should-artificial-turf-be-cleaned-in-arizona", label: "How often to clean artificial turf" },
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

  {
    slug: "cleaning-artificial-turf-after-monsoon-storms",
    title: "Cleaning Artificial Turf After a Monsoon Storm",
    shortTitle: "Cleaning Artificial Turf After a Monsoon Storm",
    description:
      "How Arizona homeowners can clean up artificial turf after monsoon dust storms and heavy rain, what to check, and when a professional cleaning makes sense.",
    category: "Seasonal Care",
    readTime: "5 min read",
    datePublished: "2026-12-16",
    dateModified: "2026-12-16",
    image: "/images/gallery/gallery-5.jpg",
    imageAlt: "Artificial turf backyard after cleaning",
    featured: true,

    sections: [
      {
        heading: "Why monsoon season is hard on turf",
        paragraphs: [
          "Arizona's monsoon season officially runs from June 15 through September 30. It brings dust storms, strong winds and sudden heavy rain, often in the same afternoon.",
          "Artificial turf handles rain well, but wind-blown dust, leaves, palm fronds and other debris settle into the blades and infill. When rain follows a dust storm, some of that dust washes down into the turf instead of off of it.",
        ],
      },
      {
        heading: "What to do after a storm",
        paragraphs: ["A few simple steps right after a storm keep the mess from working its way into the turf."],
        bullets: [
          "Pick up larger debris like branches and fronds by hand first.",
          "Use a leaf blower on a low setting to clear leaves and loose debris.",
          "Rinse dusty areas with a garden hose to wash fine dust down and off the surface.",
          "Brush flattened areas against the grain so the blades stand back up.",
          "Avoid sharp tools or stiff metal rakes that can damage the turf fibers.",
        ],
      },
      {
        heading: "Check your drainage",
        paragraphs: [
          "Turf is designed to let water drain through it. If you see water standing on the turf long after a storm, the infill or the base underneath may be packed with dirt and debris.",
          "Standing water, a muddy smell or spots that stay soggy are worth having looked at, because slow drainage tends to get worse over time.",
        ],
      },
      {
        heading: "Pets and storms",
        paragraphs: [
          "Heat and moisture together can make pet odor more noticeable after a storm. If your turf smells worse once things dry out, the buildup is below the surface, and a deep cleaning with odor treatment is usually what clears it up.",
        ],
      },
      {
        heading: "When to call a professional",
        paragraphs: [
          "If your turf still looks dull or matted after cleanup, drains slowly or has an odor that won't go away, a professional cleaning and power brushing can lift out what a hose and blower can't.",
          "Valley Turf Revival cleans artificial turf throughout Queen Creek, the East Valley and the rest of the Valley. Request a free quote and we'll help figure out what your turf needs.",
        ],
      },
    ],

    faq: [
      {
        question: "Can I pressure wash my artificial turf after a dust storm?",
        answer:
          "A garden hose is usually enough for dust. High pressure aimed too close can push infill around or damage the fibers, so it's best kept for stuck-on messes and done carefully.",
      },
      {
        question: "Is standing water on artificial turf normal?",
        answer:
          "Water should drain through within a short time. Water that sits for a long time can mean the infill or base is packed with debris and drainage is slowing down.",
      },
      {
        question: "When is monsoon season in Arizona?",
        answer: "Arizona's monsoon season officially runs from June 15 through September 30.",
      },
    ],
  },

  {
    slug: "artificial-turf-infill-when-to-add-more",
    title: "Turf Infill: What It Is and When to Top It Up",
    shortTitle: "Artificial Turf Infill: When It Needs a Refresh",
    description:
      "What infill for artificial turf is, the common types, the signs yours has worn thin, and how a turf infill top-up or replacement works.",
    category: "Turf Maintenance",
    readTime: "5 min read",
    datePublished: "2026-12-16",
    dateModified: "2026-12-23",
    image: "/images/gallery/gallery-6.jpg",
    imageAlt: "Close-up of artificial turf in an Arizona backyard",
    featured: true,

    sections: [
      {
        heading: "What is infill for artificial turf?",
        paragraphs: [
          "Infill is the layer of granules brushed down between the turf blades. Depending on the turf, it may be sand, coated sand, rubber or a mineral product designed to help control odor.",
          "You usually can't see much of it, but it does a lot of work.",
        ],
      },
      {
        heading: "What infill does",
        paragraphs: ["Infill is a big part of why turf looks and feels like a lawn instead of a rug."],
        bullets: [
          "Helps the blades stand up instead of lying flat.",
          "Weighs the turf down so it stays in place.",
          "Adds cushion underfoot.",
          "Protects the backing from sun and wear.",
          "In pet areas, some infills help control odor.",
        ],
      },
      {
        heading: "Common types of turf infill",
        paragraphs: ["Home lawns usually have one of these, or a mix:"],
        bullets: [
          "Silica sand: rounded, washed sand that adds weight and helps blades stand up.",
          "Coated sand: sand with a colored coating, made to stay looser and cleaner than plain sand.",
          "Zeolite: a natural mineral that helps trap the ammonia smell from pet urine.",
          "Crumb rubber: soft underfoot and common on sports fields, but it holds heat in the sun.",
        ],
      },
      {
        heading: "Signs your infill has worn thin",
        paragraphs: [
          "Infill slowly shifts, washes out or gets packed down with heavy use, wind and rain. Watch for these signs:",
        ],
        bullets: [
          "Blades that stay flat even after brushing.",
          "The backing showing through between the blades.",
          "Seams that have become easier to see.",
          "Turf that feels harder or thinner underfoot.",
          "Bare-looking spots in high-traffic or pet areas.",
        ],
      },
      {
        heading: "What an infill refresh involves",
        paragraphs: [
          "A refresh starts with cleaning the turf and brushing up the blades so new infill can settle down between them. Infill is then spread over the worn areas and brushed in.",
          "Cleaning first matters: adding new infill on top of dirt, debris and pet waste buildup traps the problem instead of fixing it.",
        ],
      },
      {
        heading: "Top-up or full replacement?",
        paragraphs: [
          "A top-up adds infill where the lawn has gone thin. For most home lawns, that and a good cleaning are enough.",
          "Full replacement means taking out the old infill and starting over. It's a bigger job, usually saved for turf where the infill has packed solid or an odor won't clear after deep cleaning.",
        ],
      },
      {
        heading: "Getting help",
        paragraphs: [
          "Infill replacement is one of the services Valley Turf Revival offers along with turf cleaning, power brushing and pet odor removal. If you're not sure whether your turf needs more infill, request a free quote and we can take a look.",
        ],
        links: [
          { href: "/services/turf-cleaning", label: "See our turf cleaning service" },
          { href: "/service-areas", label: "Find your city" },
        ],
      },
    ],

    faq: [
      {
        question: "Does artificial turf need infill replacement over time?",
        answer:
          "It usually needs topping up rather than replacing. Infill shifts, washes out and packs down with use, so have the level checked when your turf is cleaned and add more where it's thin.",
      },
      {
        question: "How do I know what kind of infill my turf has?",
        answer:
          "Your installer's paperwork may list it. If not, a professional can usually tell by looking at it and recommend a matching product.",
      },
      {
        question: "Does infill help with pet odor?",
        answer:
          "Some infills are made to help control odor, but no infill replaces cleaning. Odor comes from buildup in the infill, so regular cleaning is still needed.",
      },
      {
        question: "Can I add infill myself?",
        answer:
          "It can be done, but the turf should be cleaned and brushed first, and the infill needs to be spread evenly and brushed in so it settles between the blades.",
      },
    ],
  },

  {
    slug: "artificial-turf-cleaning-before-selling-your-home",
    title: "Getting Your Artificial Turf Ready Before You Sell Your Home",
    shortTitle: "Turf Cleaning Before You Sell Your Home",
    description:
      "Simple ways to get artificial turf looking and smelling its best for listing photos and showings when you sell a home in Arizona.",
    category: "Home Selling",
    readTime: "4 min read",
    datePublished: "2026-12-16",
    dateModified: "2026-12-16",
    image: "/images/gallery/gallery-7.jpg",
    imageAlt: "Clean artificial turf yard ready for listing photos",
    featured: true,

    sections: [
      {
        heading: "Buyers notice the yard",
        paragraphs: [
          "The backyard shows up in listing photos and it's one of the first places buyers walk during a showing. Turf that looks flat, dusty or stained, or smells like pets, works against the rest of the work you've put into getting the house ready.",
        ],
      },
      {
        heading: "Time it for listing photos",
        paragraphs: [
          "The best time for a deep cleaning is a few days before your listing photos are taken. The blades have time to stand back up after brushing, and the turf looks its fullest in pictures.",
        ],
      },
      {
        heading: "Deal with pet odor before showings",
        paragraphs: [
          "If you have dogs, odor is the biggest thing to address. Buyers walking the yard on a warm day will notice it, and air fresheners or a quick rinse only cover it up for a short time.",
          "Pet odor removal treats the bacteria trapped in the infill so the smell is gone rather than masked.",
        ],
      },
      {
        heading: "A quick pre-listing checklist",
        paragraphs: ["Before photos and showings:"],
        bullets: [
          "Pick up pet waste and remove debris.",
          "Have the turf deep cleaned and power brushed.",
          "Treat pet areas for odor.",
          "Check edges and seams and fix anything lifting.",
          "Refresh thin infill in high-traffic areas.",
          "Keep up with pet waste daily while the house is on the market.",
        ],
      },
      {
        heading: "Help getting ready",
        paragraphs: [
          "Valley Turf Revival cleans artificial turf throughout Queen Creek, the East Valley and the rest of the Valley. If you're getting ready to list, request a free quote and let us know your photo date.",
        ],
      },
    ],

    faq: [
      {
        question: "How far ahead of listing photos should turf be cleaned?",
        answer:
          "A few days ahead works well, so the blades have time to stand back up after brushing and the turf looks its fullest.",
      },
      {
        question: "Will cleaning remove old pet stains?",
        answer:
          "Cleaning removes buildup and odor, and many stains lift with it. Some discoloration can be permanent, so it's worth having the turf looked at early.",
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