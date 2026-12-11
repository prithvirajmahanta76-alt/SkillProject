from typing import Dict, List, Optional

# Standardized Pharmacological Class & Cross-Reactivity Matrix (India NLEM / SNOMED-CT aligned)
DRUG_CLASS_MATRIX: List[Dict[str, object]] = [
    {
        "class_label": "Beta-lactam / Penicillin",
        "members": [
            "penicillin", "amoxicillin", "ampicillin", "piperacillin",
            "augmentin", "cloxacillin", "benzathine", "amox",
        ],
        "cross_reactive": [
            "cefixime", "ceftriaxone", "cefuroxime", "cephalexin", "cefpodoxime",
        ],
        "safe_alternative": "Avoid all penicillins/cephalosporins. Consider Azithromycin (Macrolide) or non-beta-lactam alternative after physician review.",
    },
    {
        "class_label": "NSAID",
        "members": [
            "ibuprofen", "brufen", "combiflam", "diclofenac",
            "aceclofenac", "naproxen", "aspirin", "ketorolac", "nimesulide",
        ],
        "cross_reactive": ["indomethacin", "piroxicam"],
        "safe_alternative": "Consider Paracetamol (Dolo 650 / Acetaminophen) for analgesia or antipyretic relief.",
    },
    {
        "class_label": "Sulfonamide",
        "members": [
            "sulfa", "sulfamethoxazole", "cotrimoxazole", "bactrim", "sulfasalazine",
        ],
        "cross_reactive": ["furosemide", "acetazolamide", "celecoxib"],
        "safe_alternative": "Select non-sulfonamide antimicrobial or diuretic agent.",
    },
    {
        "class_label": "Fluoroquinolone",
        "members": ["ciprofloxacin", "levofloxacin", "ofloxacin", "moxifloxacin", "norfloxacin"],
        "cross_reactive": [],
        "safe_alternative": "Consider Beta-lactam or Macrolide based on sensitivity and allergy history.",
    },
    {
        "class_label": "Macrolide",
        "members": ["azithromycin", "azithral", "erythromycin", "clarithromycin"],
        "cross_reactive": [],
        "safe_alternative": "Consider Doxycycline or non-macrolide antibiotic per clinician judgment.",
    },
]


def check_drug_allergy_conflicts(allergies: List[str], drug_name: Optional[str]) -> Optional[Dict[str, str]]:
    """Checks direct allergen match plus pharmacological class and cross-reactivity."""
    if not drug_name or not allergies:
        return None

    drug_low = drug_name.lower()

    # 1. Direct exact / substring match first
    for allergen in allergies:
        a_low = allergen.strip().lower()
        if not a_low:
            continue
        if a_low in drug_low:
            return {
                "allergen_detected": allergen,
                "match_type": "EXACT",
                "drug_class": "Direct Allergen Match",
                "severity": "CRITICAL",
                "reason": f"Direct allergen '{allergen}' detected in prescribed drug '{drug_name}'.",
                "safe_alternative": "Discontinue immediately and select an alternative outside this drug class.",
            }

    # 2. Class-level & cross-reactive match
    for allergen in allergies:
        a_low = allergen.strip().lower()
        if not a_low:
            continue
        for entry in DRUG_CLASS_MATRIX:
            members: List[str] = entry["members"]  # type: ignore[assignment]
            cross: List[str] = entry["cross_reactive"]  # type: ignore[assignment]
            allergen_in_class = any(m in a_low or a_low in m for m in members)
            if not allergen_in_class:
                continue

            if any(m in drug_low for m in members):
                return {
                    "allergen_detected": allergen,
                    "match_type": "SAME_CLASS",
                    "drug_class": str(entry["class_label"]),
                    "severity": "CRITICAL",
                    "reason": f"'{drug_name}' belongs to the same {entry['class_label']} class as documented allergen '{allergen}'.",
                    "safe_alternative": str(entry["safe_alternative"]),
                }
            if any(c in drug_low for c in cross):
                return {
                    "allergen_detected": allergen,
                    "match_type": "CROSS_REACTIVE",
                    "drug_class": str(entry["class_label"]),
                    "severity": "HIGH",
                    "reason": f"Potential {entry['class_label']} cross-sensitivity between '{drug_name}' and documented allergen '{allergen}'.",
                    "safe_alternative": str(entry["safe_alternative"]),
                }

    return None
