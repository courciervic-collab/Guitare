"""Génère le modèle « Budget mensuel 2027 » (Excel et Google Sheets).

    python3 generer.py   ->  Budget-mensuel-2027.xlsx (vierge)
                             Budget-mensuel-2027-exemple.xlsx (pré-rempli)
"""
import datetime
import os
import random

import xlsxwriter

ANNEE = 2027
MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août",
        "Septembre", "Octobre", "Novembre", "Décembre"]
MOIS_COURT = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."]

# (type, catégorie, montant prévu de l'exemple)
CATEGORIES = [
    ("Revenus", "Salaire", 2300), ("Revenus", "Salaire conjoint·e", 0), ("Revenus", "Aides et allocations", 120),
    ("Revenus", "Revenus complémentaires", 150), ("Revenus", "Autres revenus", 0),
    ("Dépenses fixes", "Loyer ou crédit immobilier", 780), ("Dépenses fixes", "Électricité et chauffage", 85),
    ("Dépenses fixes", "Eau", 25), ("Dépenses fixes", "Internet et téléphone", 45),
    ("Dépenses fixes", "Assurances", 60), ("Dépenses fixes", "Mutuelle santé", 38),
    ("Dépenses fixes", "Transports (abonnement)", 86), ("Dépenses fixes", "Crédits", 0),
    ("Dépenses fixes", "Abonnements (streaming, sport)", 35), ("Dépenses fixes", "Impôts", 110),
    ("Dépenses variables", "Courses alimentaires", 320), ("Dépenses variables", "Restaurants et sorties", 110),
    ("Dépenses variables", "Carburant", 60), ("Dépenses variables", "Santé", 30),
    ("Dépenses variables", "Vêtements", 50), ("Dépenses variables", "Maison et entretien", 40),
    ("Dépenses variables", "Loisirs et culture", 60), ("Dépenses variables", "Enfants", 0),
    ("Dépenses variables", "Cadeaux", 30), ("Dépenses variables", "Vacances", 80),
    ("Dépenses variables", "Animaux", 0), ("Dépenses variables", "Divers", 50),
    ("Épargne", "Épargne de précaution", 150), ("Épargne", "Livret A", 100),
    ("Épargne", "Projet (voyage, achat)", 100), ("Épargne", "Investissements", 50), ("Épargne", "Retraite", 0),
]
TYPES = ["Revenus", "Dépenses fixes", "Dépenses variables", "Épargne"]
N = len(CATEGORIES)
NB_LIGNES = 1000  # lignes de saisie dans Transactions

# Palette
ENCRE, VERT, VERT_CLAIR, FOND, SAISIE = "#1F2A37", "#2F6F5E", "#DCEBE5", "#F4F7F5", "#FFF8E1"
ROUGE, GRIS, LIGNE = "#C2452D", "#6B7280", "#D5DDD9"
COULEUR_TYPE = {"Revenus": "#2F6F5E", "Dépenses fixes": "#3D5A80", "Dépenses variables": "#C77D2E", "Épargne": "#7A5C99"}
EUR = '#,##0.00 "€"'
EUR0 = '#,##0 "€"'

# Emplacements (lignes Excel, à partir de 1)
R_CAT = 9            # Réglages : première catégorie
B_CAT = 5            # Budget : première catégorie
B_TOT = B_CAT + N + 1  # Budget : première ligne de total
T_PREM = 5           # Transactions : première ligne de saisie
T_DER = T_PREM + NB_LIGNES - 1

TR_MONTANT = f"Transactions!$D${T_PREM}:$D${T_DER}"
TR_CAT = f"Transactions!$C${T_PREM}:$C${T_DER}"
TR_MOIS = f"Transactions!$E${T_PREM}:$E${T_DER}"
TR_TYPE = f"Transactions!$F${T_PREM}:$F${T_DER}"


def exemple_transactions():
    """Trois mois de mouvements plausibles, toujours les mêmes d'une génération à l'autre."""
    rnd = random.Random(7)
    prevu = {nom: m for _, nom, m in CATEGORIES}
    lignes = []
    for mois in (1, 2, 3):
        d = lambda j: datetime.date(ANNEE, mois, j)
        fixes = [(1, "Salaire", "Salaire", 2300), (5, "CAF", "Aides et allocations", 120),
                 (3, "Loyer", "Loyer ou crédit immobilier", 780), (6, "EDF", "Électricité et chauffage", rnd.choice([79, 85, 92, 104])),
                 (8, "Facture d'eau", "Eau", 25), (10, "Box et forfait mobile", "Internet et téléphone", 44.98),
                 (4, "Assurance habitation et auto", "Assurances", 60), (4, "Mutuelle", "Mutuelle santé", 38),
                 (2, "Pass transports", "Transports (abonnement)", 86), (12, "Streaming et salle de sport", "Abonnements (streaming, sport)", 34.98),
                 (15, "Prélèvement impôts", "Impôts", 110), (2, "Virement épargne de précaution", "Épargne de précaution", 150),
                 (2, "Virement Livret A", "Livret A", 100), (2, "Virement projet voyage", "Projet (voyage, achat)", 100),
                 (2, "Versement PEA", "Investissements", 50)]
        for j, lib, cat, m in fixes:
            lignes.append((d(j), lib, cat, m))
        if mois != 2:
            lignes.append((d(20), "Vente en ligne", "Revenus complémentaires", rnd.choice([90, 140, 185])))
        variables = [("Courses alimentaires", ["Supermarché", "Marché", "Boulangerie", "Épicerie"], 6),
                     ("Restaurants et sorties", ["Restaurant", "Bar entre amis", "Pizza à emporter"], 3),
                     ("Carburant", ["Plein d'essence"], 1), ("Santé", ["Pharmacie", "Médecin"], 1),
                     ("Vêtements", ["Vêtements"], 1), ("Maison et entretien", ["Bricolage", "Produits ménagers"], 1),
                     ("Loisirs et culture", ["Cinéma", "Livres", "Concert"], 2), ("Cadeaux", ["Cadeau d'anniversaire"], 1),
                     ("Divers", ["Coiffeur", "Retrait espèces", "Frais divers"], 2)]
        for cat, libs, nb in variables:
            total = prevu[cat] * rnd.uniform(0.7, 1.25)
            parts = [rnd.uniform(0.6, 1.4) for _ in range(nb)]
            for p in parts:
                lignes.append((d(rnd.randint(1, 28)), rnd.choice(libs), cat, round(total * p / sum(parts), 2)))
    lignes.append((datetime.date(ANNEE, 2, 13), "Réservation week-end", "Vacances", 210))
    return sorted(lignes, key=lambda x: x[0])


def generer(chemin, exemple):
    wb = xlsxwriter.Workbook(chemin)
    wb.set_properties({"title": f"Budget mensuel {ANNEE}", "subject": "Budget personnel"})
    base = {"font_name": "Calibri", "font_size": 11, "font_color": ENCRE, "valign": "vcenter"}
    F = lambda **kw: wb.add_format({**base, **kw})

    titre = F(bold=True, font_size=22)
    sous = F(font_color=GRIS, font_size=11)
    entete = F(bold=True, font_color="#FFFFFF", bg_color=ENCRE, border=1, border_color=ENCRE)
    entete_d = F(bold=True, font_color="#FFFFFF", bg_color=ENCRE, align="right", border=1, border_color=ENCRE)
    cell = F(bottom=1, bottom_color=LIGNE)
    cell_eur = F(bottom=1, bottom_color=LIGNE, num_format=EUR)
    saisie = F(bg_color=SAISIE, border=1, border_color=LIGNE)
    saisie_eur = F(bg_color=SAISIE, border=1, border_color=LIGNE, num_format=EUR)
    saisie_date = F(bg_color=SAISIE, border=1, border_color=LIGNE, num_format="dd/mm/yyyy", align="left")
    total = F(bold=True, top=1, top_color=ENCRE, bg_color=FOND)
    total_eur = F(bold=True, top=1, top_color=ENCRE, bg_color=FOND, num_format=EUR)
    fort = F(bold=True, bg_color=VERT_CLAIR, font_size=12)
    fort_eur = F(bold=True, bg_color=VERT_CLAIR, font_size=12, num_format=EUR)
    pct = F(bottom=1, bottom_color=LIGNE, num_format="0%", font_color=GRIS)
    barre = F(bottom=1, bottom_color=LIGNE, font_color=VERT, font_size=9)
    rouge = F(font_color=ROUGE)
    vert = F(font_color=VERT)
    type_fmt = {t: F(bold=True, font_color="#FFFFFF", bg_color=c) for t, c in COULEUR_TYPE.items()}
    puce = {t: F(font_color=c, bold=True, bottom=1, bottom_color=LIGNE) for t, c in COULEUR_TYPE.items()}

    notice = wb.add_worksheet("Mode d'emploi")
    dash = wb.add_worksheet("Tableau de bord")
    budget = wb.add_worksheet("Budget")
    trans = wb.add_worksheet("Transactions")
    annee = wb.add_worksheet("Année")
    regl = wb.add_worksheet("Réglages")
    for ws, couleur in ((notice, GRIS), (dash, VERT), (budget, "#3D5A80"), (trans, "#C77D2E"), (annee, "#7A5C99"), (regl, GRIS)):
        ws.hide_gridlines(2)
        ws.set_tab_color(couleur)
        ws.set_default_row(20)
        ws.set_landscape()
        ws.fit_to_pages(1, 0)

    # ---------- Réglages ----------
    regl.set_column("A:A", 22); regl.set_column("B:B", 36); regl.set_column("C:C", 4); regl.set_column("D:D", 16)
    regl.set_row(0, 34)
    regl.write("A1", "Réglages", titre)
    regl.write("A2", "Les cases jaunes sont à toi : adapte-les à ta situation.", sous)
    regl.write("A4", "Année", cell); regl.write("B4", ANNEE, F(bg_color=SAISIE, border=1, border_color=LIGNE, align="left"))
    regl.write("A5", "Solde du compte au 1er janvier", cell); regl.write("B5", 1250 if exemple else 0, saisie_eur)
    regl.write("A6", "Mois affiché (calculé)", F(font_color=GRIS))
    regl.write_formula("B6", "=IFERROR(MATCH('Tableau de bord'!$C$4,Mois,0),1)", F(font_color=GRIS, align="left"), 1)
    regl.write("A8", "Type", entete); regl.write("B8", "Catégorie (renomme-la librement)", entete); regl.write("D8", "Mois", entete)
    for i, (t, nom, _) in enumerate(CATEGORIES):
        regl.write(R_CAT - 1 + i, 0, t, puce[t])
        regl.write(R_CAT - 1 + i, 1, nom, saisie)
    for i, m in enumerate(MOIS):
        regl.write(R_CAT - 1 + i, 3, m, cell)
    regl.write(R_CAT + N, 0, "Astuce : une catégorie inutile ? Renomme-la ou laisse son budget à zéro.", sous)
    wb.define_name("Cats", f"='Réglages'!$B${R_CAT}:$B${R_CAT + N - 1}")
    wb.define_name("Types", f"='Réglages'!$A${R_CAT}:$A${R_CAT + N - 1}")
    wb.define_name("Mois", f"='Réglages'!$D${R_CAT}:$D${R_CAT + 11}")
    wb.define_name("MoisNum", "='Réglages'!$B$6")
    wb.define_name("SoldeDepart", "='Réglages'!$B$5")

    # ---------- Budget ----------
    budget.set_column("A:A", 19); budget.set_column("B:B", 32); budget.set_column("C:N", 11); budget.set_column("O:O", 13)
    budget.set_row(0, 34)
    budget.write("A1", "Budget prévu", titre)
    budget.write("A2", "Saisis dans les cases jaunes ce que tu prévois de gagner, dépenser et épargner chaque mois.", sous)
    budget.write("A4", "Type", entete); budget.write("B4", "Catégorie", entete)
    for m in range(12):
        budget.write(3, 2 + m, MOIS_COURT[m], entete_d)
    budget.write("O4", "Total année", entete_d)
    for i, (t, nom, prevu) in enumerate(CATEGORIES):
        r = B_CAT + i
        budget.write_formula(r - 1, 0, f"='Réglages'!A{R_CAT + i}", puce[t], t)
        budget.write_formula(r - 1, 1, f"='Réglages'!B{R_CAT + i}", cell, nom)
        for m in range(12):
            if exemple and prevu:
                budget.write_number(r - 1, 2 + m, prevu, saisie_eur)
            else:
                budget.write_blank(r - 1, 2 + m, None, saisie_eur)
        budget.write_formula(r - 1, 14, f"=SUM(C{r}:N{r})", total_eur)
    plage_t = f"$A${B_CAT}:$A${B_CAT + N - 1}"
    for k, t in enumerate(TYPES):
        r = B_TOT + k
        budget.write(r - 1, 0, "", total); budget.write(r - 1, 1, "Total " + t.lower(), total)
        for c in range(2, 15):
            col = xlsxwriter.utility.xl_col_to_name(c)
            budget.write_formula(r - 1, c, f'=SUMIF({plage_t},"{t}",{col}${B_CAT}:{col}${B_CAT + N - 1})', total_eur)
    r = B_TOT + 4
    budget.write(r - 1, 0, "", fort); budget.write(r - 1, 1, "Reste à répartir", fort)
    for c in range(2, 15):
        col = xlsxwriter.utility.xl_col_to_name(c)
        budget.write_formula(r - 1, c, f"={col}{B_TOT}-{col}{B_TOT + 1}-{col}{B_TOT + 2}-{col}{B_TOT + 3}", fort_eur)
    budget.conditional_format(r - 1, 2, r - 1, 14, {"type": "cell", "criteria": "<", "value": 0, "format": rouge})
    budget.write(r, 1, "Objectif : zéro. Chaque euro a une destination.", sous)
    budget.freeze_panes(4, 2)

    # ---------- Transactions ----------
    trans.set_column("A:A", 13); trans.set_column("B:B", 38); trans.set_column("C:C", 32); trans.set_column("D:D", 14)
    trans.set_column("E:F", 12, None, {"hidden": True})
    trans.set_row(0, 34)
    trans.write("A1", "Transactions", titre)
    trans.write("A2", "Une ligne par rentrée ou dépense. Montants toujours positifs : la catégorie dit si c'est un revenu ou une dépense.", sous)
    for c, h in enumerate(["Date", "Description", "Catégorie", "Montant", "Mois", "Type"]):
        trans.write(3, c, h, entete_d if c == 3 else entete)
    lignes = exemple_transactions() if exemple else []
    for i in range(NB_LIGNES):
        r = T_PREM + i
        if i < len(lignes):
            d, lib, cat, m = lignes[i]
            trans.write_datetime(r - 1, 0, d, saisie_date); trans.write(r - 1, 1, lib, saisie)
            trans.write(r - 1, 2, cat, saisie); trans.write_number(r - 1, 3, m, saisie_eur)
        else:
            trans.write_blank(r - 1, 0, None, saisie_date); trans.write_blank(r - 1, 1, None, saisie)
            trans.write_blank(r - 1, 2, None, saisie); trans.write_blank(r - 1, 3, None, saisie_eur)
        trans.write_formula(r - 1, 4, f'=IF(A{r}="","",MONTH(A{r}))', None, "")
        trans.write_formula(r - 1, 5, f'=IF(C{r}="","",IFERROR(INDEX(Types,MATCH(C{r},Cats,0)),""))', None, "")
    trans.data_validation(T_PREM - 1, 2, T_DER - 1, 2, {
        "validate": "list", "source": "=Cats", "error_title": "Catégorie inconnue",
        "error_message": "Choisis une catégorie dans la liste (elle se modifie dans l'onglet Réglages)."})
    trans.data_validation(T_PREM - 1, 3, T_DER - 1, 3, {
        "validate": "decimal", "criteria": ">=", "value": 0, "error_title": "Montant",
        "error_message": "Saisis un montant positif, sans signe moins."})
    trans.freeze_panes(4, 0)
    trans.autofilter(3, 0, T_DER - 1, 3)

    # ---------- Tableau de bord ----------
    dash.set_column("A:A", 2); dash.set_column("B:B", 33); dash.set_column("C:E", 14); dash.set_column("F:F", 9)
    dash.set_column("G:G", 15); dash.set_column("H:H", 3); dash.set_column("I:P", 11)
    dash.set_row(0, 34)
    dash.write("B1", f"Mon budget {ANNEE}", titre)
    dash.write("B2", "Choisis le mois dans la case jaune : tout le reste se met à jour.", sous)
    dash.set_row(3, 28)
    dash.write("B4", "Mois affiché", F(bold=True, font_size=13))
    dash.write("C4", "Mars" if exemple else "Janvier", F(bold=True, font_size=13, bg_color=SAISIE, border=1, border_color=LIGNE, align="center"))
    dash.data_validation("C4", {"validate": "list", "source": "=Mois"})
    dash.write("E4", "Reste à vivre", F(bold=True, font_size=13, align="right"))
    dash.merge_range("F4:G4", "", F(bold=True, font_size=15, num_format=EUR0, bg_color=VERT_CLAIR, align="center"))
    dash.write_formula("F4", "=D11", F(bold=True, font_size=15, num_format=EUR0, bg_color=VERT_CLAIR, align="center"))

    dash.write("B6", "En résumé", entete)
    for c, h in zip("CDE", ["Prévu", "Réel", "Écart"]):
        dash.write(f"{c}6", h, entete_d)
    dash.write("F6", "", entete); dash.write("G6", "", entete)
    for k, t in enumerate(TYPES):
        r = 7 + k
        dash.write(r - 1, 1, t, puce[t])
        dash.write_formula(r - 1, 2, f"=INDEX(Budget!$C${B_TOT + k}:$N${B_TOT + k},MoisNum)", cell_eur)
        dash.write_formula(r - 1, 3, f'=SUMIFS({TR_MONTANT},{TR_TYPE},"{t}",{TR_MOIS},MoisNum)', cell_eur)
        dash.write_formula(r - 1, 4, f"=D{r}-C{r}" if t in ("Revenus", "Épargne") else f"=C{r}-D{r}", cell_eur)
    dash.write("B11", "Reste à vivre", fort)
    dash.write_formula("C11", "=C7-C8-C9-C10", fort_eur)
    dash.write_formula("D11", "=D7-D8-D9-D10", fort_eur)
    dash.write_formula("E11", "=D11-C11", fort_eur)
    dash.write("B12", "Écart positif = bonne nouvelle (plus de revenus ou moins de dépenses que prévu).", sous)

    r = 14
    dash.write(r - 1, 1, "Détail par catégorie", entete)
    for c, h in zip("CDEF", ["Prévu", "Réel", "Écart", "Utilisé"]):
        dash.write(f"{c}{r}", h, entete_d)
    dash.write(f"G{r}", "", entete)
    r += 1
    lignes_var = []
    debut_detail = r
    for t in TYPES:
        dash.write(r - 1, 1, t, type_fmt[t])
        for c in range(2, 7):
            dash.write(r - 1, c, "", type_fmt[t])
        r += 1
        premier = r
        for i, (tt, nom, _) in enumerate(CATEGORIES):
            if tt != t:
                continue
            dash.write_formula(r - 1, 1, f"='Réglages'!B{R_CAT + i}", cell, nom)
            dash.write_formula(r - 1, 2, f"=INDEX(Budget!$C${B_CAT + i}:$N${B_CAT + i},MoisNum)", cell_eur)
            dash.write_formula(r - 1, 3, f"=SUMIFS({TR_MONTANT},{TR_CAT},B{r},{TR_MOIS},MoisNum)", cell_eur)
            dash.write_formula(r - 1, 4, f"=D{r}-C{r}" if t in ("Revenus", "Épargne") else f"=C{r}-D{r}", cell_eur)
            dash.write_formula(r - 1, 5, f'=IF(C{r}=0,"",D{r}/C{r})', pct)
            dash.write_formula(r - 1, 6, f'=IF(C{r}=0,"",REPT("█",MIN(10,ROUND(D{r}/C{r}*10,0))))', barre)
            if t == "Dépenses variables":
                lignes_var.append(r)
            r += 1
        dash.write(r - 1, 1, "Total " + t.lower(), total)
        for c, col in ((2, "C"), (3, "D"), (4, "E")):
            dash.write_formula(r - 1, c, f"=SUM({col}{premier}:{col}{r - 1})", total_eur)
        dash.write_formula(r - 1, 5, f'=IF(C{r}=0,"",D{r}/C{r})', F(bold=True, top=1, top_color=ENCRE, bg_color=FOND, num_format="0%"))
        dash.write(r - 1, 6, "", total)
        if t in ("Dépenses fixes", "Dépenses variables"):  # dépassement en rouge
            dash.conditional_format(premier - 1, 5, r - 2, 6, {"type": "formula", "criteria": f"=AND($C{premier}>0,$D{premier}>$C{premier})", "format": rouge})
        r += 2
    fin_detail = r
    for plage in ("E7:E11", f"E{debut_detail}:E{fin_detail}"):
        dash.conditional_format(plage, {"type": "cell", "criteria": "<", "value": 0, "format": rouge})
        dash.conditional_format(plage, {"type": "cell", "criteria": ">", "value": 0, "format": vert})

    g1 = wb.add_chart({"type": "column"})
    for col, nom, couleur in (("C", "Prévu", "#B8C4BF"), ("D", "Réel", VERT)):
        g1.add_series({"name": nom, "categories": "='Tableau de bord'!$B$7:$B$10", "values": f"='Tableau de bord'!${col}$7:${col}$10",
                       "fill": {"color": couleur}, "gap": 80})
    g1.set_title({"name": "Prévu et réel du mois", "name_font": {"size": 12, "color": ENCRE}})
    g1.set_legend({"position": "bottom"}); g1.set_y_axis({"num_format": EUR0, "major_gridlines": {"visible": True, "line": {"color": LIGNE}}})
    g1.set_chartarea({"border": {"color": LIGNE}}); g1.set_size({"width": 610, "height": 280})
    dash.insert_chart("I4", g1)

    g2 = wb.add_chart({"type": "bar"})
    v1, v2 = lignes_var[0], lignes_var[-1]
    for col, nom, couleur in (("C", "Prévu", "#B8C4BF"), ("D", "Réel", "#C77D2E")):
        g2.add_series({"name": nom, "categories": f"='Tableau de bord'!$B${v1}:$B${v2}", "values": f"='Tableau de bord'!${col}${v1}:${col}${v2}",
                       "fill": {"color": couleur}, "gap": 60})
    g2.set_title({"name": "Dépenses variables : où part l'argent", "name_font": {"size": 12, "color": ENCRE}})
    g2.set_legend({"position": "bottom"}); g2.set_y_axis({"reverse": True})
    g2.set_x_axis({"num_format": EUR0, "major_gridlines": {"visible": True, "line": {"color": LIGNE}}})
    g2.set_chartarea({"border": {"color": LIGNE}}); g2.set_size({"width": 610, "height": 420})
    dash.insert_chart("I19", g2)
    dash.freeze_panes(4, 0)

    # ---------- Année ----------
    annee.set_column("A:A", 2); annee.set_column("B:B", 26); annee.set_column("C:N", 11); annee.set_column("O:O", 13)
    annee.set_row(0, 34)
    annee.write("B1", f"Vue d'ensemble {ANNEE}", titre)
    annee.write("B2", "Ce que tu as réellement gagné, dépensé et mis de côté, mois par mois. Rien à saisir ici.", sous)
    annee.write("B4", "Réel", entete)
    for m in range(12):
        annee.write(3, 2 + m, MOIS_COURT[m], entete_d)
    annee.write("O4", "Total", entete_d)
    for k, t in enumerate(TYPES):  # lignes 5 à 8
        annee.write(4 + k, 1, t, puce[t])
        for m in range(12):
            annee.write_formula(4 + k, 2 + m, f'=SUMIFS({TR_MONTANT},{TR_TYPE},"{t}",{TR_MOIS},{m + 1})', cell_eur)
        annee.write_formula(4 + k, 14, f"=SUM(C{5 + k}:N{5 + k})", total_eur)
    annee.write("B9", "Dépenses totales", total)
    annee.write("B10", "Solde du mois", total)
    annee.write("B11", "Solde du compte", fort)
    for c in range(2, 15):
        col = xlsxwriter.utility.xl_col_to_name(c)
        annee.write_formula(8, c, f"={col}6+{col}7", total_eur)
        annee.write_formula(9, c, f"={col}5-{col}6-{col}7-{col}8", total_eur)
        if c < 14:
            prec = "SoldeDepart" if c == 2 else xlsxwriter.utility.xl_col_to_name(c - 1) + "11"
            annee.write_formula(10, c, f"={prec}+{col}10", fort_eur)
    annee.write_formula("O11", "=N11", fort_eur)
    annee.conditional_format("C10:O11", {"type": "cell", "criteria": "<", "value": 0, "format": rouge})
    annee.write("B12", "Solde du compte = solde au 1er janvier + revenus − dépenses − épargne mise de côté.", sous)

    annee.write("B14", "Prévu", entete)
    for m in range(12):
        annee.write(13, 2 + m, MOIS_COURT[m], entete_d)
    annee.write("O14", "Total", entete_d)
    for k, t in enumerate(TYPES):  # lignes 15 à 18
        annee.write(14 + k, 1, t, puce[t])
        for c in range(2, 15):
            col = xlsxwriter.utility.xl_col_to_name(c)
            annee.write_formula(14 + k, c, f"=Budget!{col}{B_TOT + k}", cell_eur)

    g3 = wb.add_chart({"type": "column"})
    g3.add_series({"name": "Revenus", "categories": "='Année'!$C$4:$N$4", "values": "='Année'!$C$5:$N$5", "fill": {"color": VERT}, "gap": 70})
    g3.add_series({"name": "Dépenses totales", "categories": "='Année'!$C$4:$N$4", "values": "='Année'!$C$9:$N$9", "fill": {"color": "#C77D2E"}})
    ligne = wb.add_chart({"type": "line"})
    ligne.add_series({"name": "Solde du compte", "categories": "='Année'!$C$4:$N$4", "values": "='Année'!$C$11:$N$11",
                      "line": {"color": ENCRE, "width": 2.25}, "marker": {"type": "circle", "size": 5, "fill": {"color": ENCRE}, "border": {"color": ENCRE}}})
    g3.combine(ligne)
    g3.set_title({"name": "Revenus, dépenses et solde du compte", "name_font": {"size": 12, "color": ENCRE}})
    g3.set_legend({"position": "bottom"}); g3.set_y_axis({"num_format": EUR0, "major_gridlines": {"visible": True, "line": {"color": LIGNE}}})
    g3.set_chartarea({"border": {"color": LIGNE}}); g3.set_size({"width": 1080, "height": 330})
    annee.insert_chart("B21", g3)
    annee.freeze_panes(4, 2)

    # ---------- Mode d'emploi ----------
    notice.set_column("A:A", 2); notice.set_column("B:B", 5); notice.set_column("C:C", 110)
    notice.set_row(0, 34)
    notice.write("B1", f"Budget mensuel {ANNEE}", titre)
    notice.write("B2", "Cinq minutes pour démarrer, quelques minutes par semaine ensuite.", sous)
    etapes = [
        ("Réglages", "Indique le solde de ton compte au 1er janvier et renomme les catégories pour qu'elles te ressemblent."),
        ("Budget", "Saisis ce que tu prévois chaque mois : revenus, dépenses fixes, dépenses variables, épargne. Vise un « reste à répartir » à zéro."),
        ("Transactions", "Note chaque rentrée et chaque dépense : date, description, catégorie (liste déroulante), montant positif."),
        ("Tableau de bord", "Choisis le mois : tu vois d'un coup d'œil où tu en es par rapport à ton budget, catégorie par catégorie."),
        ("Année", "Suis l'évolution de ton solde et compare tes mois entre eux. Rien à saisir."),
    ]
    num = F(bold=True, font_color="#FFFFFF", bg_color=VERT, align="center")
    txt = F(text_wrap=True)
    for i, (onglet, texte) in enumerate(etapes):
        notice.set_row(3 + i, 36)
        notice.write(3 + i, 1, i + 1, num)
        notice.write_rich_string(3 + i, 2, F(bold=True), onglet + " : ", F(), texte, txt)
    notice.write("C10", "Les cases jaunes sont les seules à remplir. Tout le reste se calcule tout seul.", F(bold=True, bg_color=SAISIE, border=1, border_color=LIGNE))
    conseils = [
        "Google Sheets : dépose le fichier dans Google Drive, puis ouvre-le avec Google Sheets (Fichier > Enregistrer au format Google Sheets).",
        "Budget identique chaque mois ? Remplis janvier, puis copie la colonne vers les mois suivants.",
        "Une dépense annuelle (impôts, assurance) ? Inscris-la dans le mois où elle tombe, ou lisse-la sur douze mois.",
        "La liste des transactions peut être triée et filtrée avec les flèches de l'en-tête.",
        "L'épargne compte comme une sortie du compte courant : c'est de l'argent mis de côté, pas dépensé.",
    ]
    if exemple:
        conseils.insert(0, "Ce fichier est pré-rempli avec un exemple (janvier à mars) pour montrer le résultat. La version vierge est fournie à côté.")
    notice.write("C12", "Bon à savoir", F(bold=True, font_size=13))
    for i, c in enumerate(conseils):
        notice.set_row(12 + i, 30)
        notice.write(12 + i, 2, "•  " + c, txt)

    (dash if exemple else notice).activate()
    wb.close()


if __name__ == "__main__":
    ici = os.path.dirname(os.path.abspath(__file__))
    generer(os.path.join(ici, f"Budget-mensuel-{ANNEE}.xlsx"), exemple=False)
    generer(os.path.join(ici, f"Budget-mensuel-{ANNEE}-exemple.xlsx"), exemple=True)
    print("OK")
