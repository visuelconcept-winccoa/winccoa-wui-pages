// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only
/* eslint-disable sonarjs/no-duplicate-string -- a translation catalog repeats short field/column labels across UI areas by design */

/**
 * Internationalisation for the Machine Fleet 3D page.
 *
 * All user-visible strings are {@link MultiLangString} maps resolved against the
 * active WebUI language via `lit-translate` (shared singleton — same instance as
 * the app shell, so the page reacts to the user's language). Use {@link localizeDir}
 * inside templates (reactive, re-renders on language change) and {@link localize}
 * for plain-string contexts (current language at call time).
 *
 * Locale keys use the base `.utf8` form (`en_US.utf8` / `fr.utf8` / `de.utf8`) so
 * any country variant (fr_FR, de_AT, de_CH, …) still resolves — the resolver
 * falls back to the language sub-tag.
 */
import type { MultiLangString } from '@wincc-oa/wui-models/interfaces/multi-lang-string.js';
import { localize } from '@wincc-oa/wui-i18n-shared/localize-multilang.js';
import { machineTypeText } from './machine-type-labels.js';

export { localize, localizeDir } from '@wincc-oa/wui-i18n-shared/localize-multilang.js';

/** Build a tri-lingual string (English / French / German). */
export function ml(en: string, fr: string, de: string): MultiLangString {
  return { 'en_US.utf8': en, 'fr.utf8': fr, 'de.utf8': de };
}

/** Static UI strings, grouped by area. */
export const MSG = {
  shell: {
    notFound: ml('Atelier not found.', 'Atelier introuvable.', 'Werkstatt nicht gefunden.'),
    back: ml('Back', 'Retour', 'Zurück'),
    roleForbidden: ml(
      'Your groups do not hold the "view" role of this page.',
      'Vos groupes ne possèdent pas le rôle « consulter » de cette page.',
      'Ihre Gruppen besitzen die Rolle „Ansehen" dieser Seite nicht.'
    )
  },
  layout: {
    tab: ml('Layout', 'Implantation', 'Aufstellung'),
    grid: ml('Grid', 'Grille', 'Raster'),
    step: ml('Grid step', 'Pas de la grille', 'Rasterweite'),
    snap: ml('Snap to the grid', 'Aimanter à la grille', 'Am Raster einrasten'),
    snapHint: ml(
      'The edges of a symbol are set on the grid and on the lines of columns. Hold Alt to place it freely.',
      'Les bords du symbole se calent sur la grille et sur les files de poteaux. Maintenez Alt pour le poser librement.',
      'Die Kanten eines Symbols rasten am Raster und an den Stützenreihen ein. Alt halten, um frei zu platzieren.'
    ),
    tray: ml('To place', 'À placer', 'Zu platzieren'),
    trayHint: ml(
      'Drag a symbol onto the floor, or press Enter to put it in the nearest free space.',
      "Glissez un symbole sur le sol, ou appuyez sur Entrée pour le poser à l'emplacement libre le plus proche.",
      'Ziehen Sie ein Symbol auf den Boden oder drücken Sie Enter, um es auf den nächsten freien Platz zu setzen.'
    ),
    trayEmpty: ml('Every symbol is placed.', 'Tous les symboles sont placés.', 'Alle Symbole sind platziert.'),
    placeAll: ml('Place them all', 'Tout placer', 'Alle platzieren'),
    selection: ml('Selection', 'Sélection', 'Auswahl'),
    selectionHint: ml(
      'Click a symbol; Ctrl or Shift adds others, Shift and drag on the floor takes an area.',
      'Cliquez sur un symbole ; Ctrl ou Maj en ajoute d’autres, Maj et glisser sur le sol en prend plusieurs.',
      'Klicken Sie auf ein Symbol; Strg oder Umschalt fügt weitere hinzu, Umschalt und Ziehen auf dem Boden erfasst einen Bereich.'
    ),
    alignLeft: ml('Align left edges', 'Aligner à gauche', 'Links ausrichten'),
    alignCenterX: ml('Align centres vertically', 'Aligner les centres verticalement', 'Mitten vertikal ausrichten'),
    alignRight: ml('Align right edges', 'Aligner à droite', 'Rechts ausrichten'),
    alignTop: ml('Align top edges', 'Aligner en haut', 'Oben ausrichten'),
    alignCenterZ: ml('Align centres horizontally', 'Aligner les centres horizontalement', 'Mitten horizontal ausrichten'),
    alignBottom: ml('Align bottom edges', 'Aligner en bas', 'Unten ausrichten'),
    spreadX: ml('Space evenly, left to right', 'Répartir de gauche à droite', 'Waagerecht gleichmäßig verteilen'),
    spreadZ: ml('Space evenly, top to bottom', 'Répartir de haut en bas', 'Senkrecht gleichmäßig verteilen'),
    rotate: ml('Rotate by 90° (R)', 'Pivoter de 90° (R)', 'Um 90° drehen (R)'),
    duplicate: ml('Duplicate (Ctrl+D)', 'Dupliquer (Ctrl+D)', 'Duplizieren (Strg+D)'),
    remove: ml('Delete (Del)', 'Supprimer (Suppr)', 'Löschen (Entf)'),
    tidy: ml('Existing layout', 'Implantation existante', 'Bestehende Aufstellung'),
    tidyHint: ml(
      'Applies to the symbols selected, or to all of them when none is.',
      "S'applique aux symboles sélectionnés, ou à tous si aucun ne l'est.",
      'Gilt für die ausgewählten Symbole oder für alle, wenn keines ausgewählt ist.'
    ),
    alignToGrid: ml('Align to the grid', 'Aligner sur la grille', 'Am Raster ausrichten'),
    standardSizes: ml('Give the standard size', 'Mettre à la taille standard', 'Standardgröße geben'),
    size: ml('Size on the floor', "Emprise au sol", 'Grundfläche'),
    sizeStandard: ml('Standard', 'Standard', 'Standard'),
    sizeOwn: ml('Own size', 'Taille libre', 'Eigene Größe'),
    sizeModel: ml("As before the grid", "Comme avant la grille", 'Wie vor dem Raster'),
    width: ml('Width (m)', 'Largeur (m)', 'Breite (m)'),
    depth: ml('Depth (m)', 'Profondeur (m)', 'Tiefe (m)'),
    position: ml('Position', 'Position', 'Position'),
    posX: ml('X (m)', 'X (m)', 'X (m)'),
    posZ: ml('Z (m)', 'Z (m)', 'Z (m)'),
    fromBuilding: ml(
      'From the centre of the building.',
      'Depuis le centre du bâtiment.',
      'Vom Mittelpunkt des Gebäudes aus.'
    ),
    toolHint: ml(
      'Drag the symbols onto the grid. Red: two symbols overlap',
      'Glissez les symboles sur la grille. Rouge : deux symboles se chevauchent',
      'Ziehen Sie die Symbole auf das Raster. Rot: zwei Symbole überlappen sich'
    ),
    undo: ml('Undo (Ctrl+Z)', 'Annuler (Ctrl+Z)', 'Rückgängig (Strg+Z)'),
    redo: ml('Redo (Ctrl+Y)', 'Rétablir (Ctrl+Y)', 'Wiederholen (Strg+Y)')
  },
  zones: {
    tab: ml('Zones', 'Zones', 'Zonen'),
    filter: ml('Zone', 'Zone', 'Zone'),
    toolHint: ml(
      'Draw a zone on the floor, drag it to move it with its machines, drag an edge to resize it',
      'Tracez une zone sur le sol, glissez-la pour la déplacer avec ses machines, tirez un bord pour la redimensionner',
      'Zeichnen Sie eine Zone auf den Boden, ziehen Sie sie, um sie mit ihren Maschinen zu verschieben, ziehen Sie eine Kante, um die Größe zu ändern'
    ),
    none: ml(
      'No zone yet: draw one on the floor.',
      'Aucune zone : tracez-en une sur le sol.',
      'Noch keine Zone: Zeichnen Sie eine auf den Boden.'
    ),
    visualOnly: ml(
      "The zones only organise the view: the site's organisation does not change.",
      "Les zones organisent seulement la vue : l'organisation du site ne change pas.",
      'Die Zonen gliedern nur die Ansicht: Die Organisation des Standorts ändert sich nicht.'
    ),
    newName: ml('Zone', 'Zone', 'Zone'),
    name: ml('Name', 'Nom', 'Name'),
    nameTaken: ml('Another zone has this name.', 'Une autre zone porte ce nom.', 'Eine andere Zone hat diesen Namen.'),
    color: ml('Colour', 'Couleur', 'Farbe'),
    corner: ml('Corner', 'Coin', 'Ecke'),
    remove: ml('Delete the zone', 'Supprimer la zone', 'Zone löschen'),
    removeHint: ml(
      'Its machines stay where they are.',
      'Ses machines restent en place.',
      'Ihre Maschinen bleiben an ihrem Platz.'
    ),
    refused: ml(
      'Two zones cannot overlap: the zone was left as it was.',
      "Deux zones ne peuvent pas se chevaucher : la zone est restée comme elle était.",
      'Zwei Zonen dürfen sich nicht überlappen: Die Zone blieb unverändert.'
    ),
    overlapTyped: ml(
      'It would overlap another zone: not saved until it fits.',
      "Elle chevaucherait une autre zone : rien n'est enregistré tant qu'elle ne tient pas.",
      'Sie würde eine andere Zone überlappen: nicht gespeichert, bis sie passt.'
    ),
    toggle: ml('Zones', 'Zones', 'Zonen')
  },
  wizard: {
    title: ml('Add a symbol', 'Ajouter un symbole', 'Symbol hinzufügen'),
    fromExisting: ml('From the site or an atelier', 'Depuis le site ou un atelier', 'Vom Standort oder einer Werkstatt'),
    importTab: ml('Import', 'Importer', 'Importieren'),
    create: ml('New symbol', 'Nouveau symbole', 'Neues Symbol'),
    search: ml('Search…', 'Rechercher…', 'Suchen…'),
    none: ml('Nothing to add.', 'Rien à ajouter.', 'Nichts hinzuzufügen.'),
    existingNone: ml(
      'Neither the site nor another atelier offers a symbol to add.',
      'Ni le site ni un autre atelier ne propose de symbole à ajouter.',
      'Weder der Standort noch eine andere Werkstatt bietet ein Symbol an.'
    ),
    site: ml('Site', 'Site', 'Standort'),
    siteLoading: ml('Reading the site’s machines…', 'Lecture des machines du site…', 'Maschinen des Standorts werden gelesen…'),
    siteNoGroup: ml('Site — no workcenter', 'Site — sans workcenter', 'Standort — ohne Arbeitsplatz'),
    othersHead: ml('In the other ateliers', 'Dans les autres ateliers', 'In den anderen Werkstätten'),
    pasteLabel: ml('JSON of one or several symbols', 'JSON d’un ou de plusieurs symboles', 'JSON eines oder mehrerer Symbole'),
    pastePlaceholder: ml(
      'Paste here the JSON exported by a symbol or a workcenter, or choose a file.',
      'Collez ici le JSON exporté par un symbole ou un workcenter, ou choisissez un fichier.',
      'Fügen Sie hier das von einem Symbol oder Arbeitsplatz exportierte JSON ein oder wählen Sie eine Datei.'
    ),
    chooseFile: ml('Choose a file…', 'Choisir un fichier…', 'Datei auswählen…'),
    importButton: ml('Import', 'Importer', 'Importieren'),
    replaceYes: ml('Yes, replace', 'Oui, remplacer', 'Ja, ersetzen'),
    replaceNo: ml('No', 'Non', 'Nein'),
    name: ml('Name', 'Nom', 'Name'),
    type: ml('Representation', 'Représentation', 'Darstellung'),
    add: ml('Add', 'Ajouter', 'Hinzufügen'),
    cancel: ml('Cancel', 'Annuler', 'Abbrechen'),
    later: ml(
      'Everything else is set later in the symbol’s configuration.',
      'Autres réglages : configuration du symbole',
      'Alles Weitere wird danach in der Symbolkonfiguration eingestellt.'
    )
  },
  toPlace: {
    label: ml('To place', 'À placer', 'Zu platzieren'),
    hint: ml(
      'New in this atelier, or moved elsewhere in the plant: move it to its place in edit mode',
      "Nouvelle ou réaffectée : à placer en mode édition",
      'Neu in dieser Werkstatt oder umgesetzt: im Bearbeitungsmodus an ihren Platz verschieben'
    )
  },
  filterBar: {
    label: ml('Filters', 'Filtres', 'Filter'),
    reset: ml('Reset', 'Réinitialiser', 'Zurücksetzen'),
    machines: ml('machines', 'machines', 'Maschinen'),
    noMatch: ml(
      'No atelier has a machine matching the filters.',
      'Aucun atelier ne contient de machine correspondant aux filtres.',
      'Keine Werkstatt hat eine Maschine, die den Filtern entspricht.'
    )
  },
  overview: {
    settings: ml('Settings', 'Paramètres', 'Einstellungen'),
    graphicsCatalog: ml('Graphics catalog', 'Catalogue graphiques', 'Grafikkatalog'),
    closures: ml('Non-working days', 'Jours non travaillés', 'Arbeitsfreie Tage'),
    stopAnalysis: ml(
      'Stop cause analysis',
      "Analyse des causes d'arrêts",
      'Analyse der Stillstandsursachen'
    ),
    kpiAnalysis: ml('KPI analysis', 'Analyse des KPI', 'KPI-Analyse'),
    newEllipsis: ml('New…', 'Nouveau…', 'Neu…'),
    offlineNotice: ml(
      'Offline mode: changes not persisted to the datapoints (backend unavailable or write rights missing).',
      'Mode hors-ligne : modifications non persistées dans les datapoints (backend indisponible ou droits d’écriture manquants).',
      'Offline-Modus: Änderungen werden nicht in den Datapoints gespeichert (Backend nicht verfügbar oder fehlende Schreibrechte).'
    ),
    emptyNone: ml('No atelier configured.', 'Aucun atelier configuré.', 'Keine Werkstatt konfiguriert.'),
    importDemo: ml(
      'Import the demonstration atelier',
      "Importer l'atelier de démonstration",
      'Demo-Werkstatt importieren'
    ),
    openView3d: ml('Open the 3D view', 'Ouvrir la vue 3D', '3D-Ansicht öffnen'),
    machineCount: ml('machine(s)', 'machine(s)', 'Maschine(n)'),
    defaultAtelierName: ml('Atelier', 'Atelier', 'Werkstatt'),
    demoAtelierName: ml(
      'Demonstration atelier',
      'Atelier de démonstration',
      'Demo-Werkstatt'
    )
  },
  /** The embeddable `<wui-fleet-3d-view>` (src/fleet-view.ts): its states without a scene. */
  embed: {
    loading: ml('Loading the atelier…', 'Chargement de l’atelier…', 'Werkstatt wird geladen…'),
    noAtelier: ml('No atelier selected.', 'Aucun atelier sélectionné.', 'Keine Werkstatt ausgewählt.'),
    notFound: ml(
      'This atelier no longer exists in Machine Fleet.',
      'Cet atelier n’existe plus dans le parc machine.',
      'Diese Werkstatt existiert im Maschinenpark nicht mehr.'
    ),
    forbidden: ml(
      'Your groups do not hold the "view" role of Machine Fleet.',
      'Vos groupes ne possèdent pas le rôle « consulter » du parc machine.',
      'Ihre Gruppen besitzen die Rolle „Ansehen" des Maschinenparks nicht.'
    ),
    unavailable: ml(
      'The atelier data is unavailable (Machine Fleet backend not deployed or not answering).',
      'Les données de l’atelier sont indisponibles (backend du parc machine non déployé ou sans réponse).',
      'Die Werkstattdaten sind nicht verfügbar (Backend des Maschinenparks nicht bereitgestellt oder ohne Antwort).'
    ),
    retry: ml('Retry', 'Réessayer', 'Erneut versuchen')
  },
  view: {
    filterState: ml('State', 'État', 'Zustand'),
    fullscreen: ml('Full screen', 'Plein écran', 'Vollbild'),
    exitFullscreen: ml('Exit full screen', 'Quitter le plein écran', 'Vollbild beenden'),
    statFault: ml('fault', 'défaut', 'Störung'),
    statStop: ml('stopped', 'arrêt', 'Stillstand'),
    statProduction: ml('producing', 'production', 'Produktion'),
    backToAteliers: ml('Back to ateliers', 'Retour aux ateliers', 'Zurück zu den Werkstätten'),
    confirm: ml('Confirm', 'Valider', 'Bestätigen'),
    atelier: ml('Atelier', 'Atelier', 'Werkstatt'),
    resetView: ml('Reset the view', 'Réinitialiser la vue', 'Ansicht zurücksetzen'),
    roof: ml('Building roof', 'Toiture du bâtiment', 'Gebäudedach'),
    viewpoints: ml('Viewpoints', 'Points de vue', 'Ansichtspunkte'),
    stateMappings: ml("State mappings", "Mappings d'état", 'Zustandszuordnungen'),
    importAtelier: ml(
      'Import the atelier (JSON)',
      "Importer l'atelier (JSON)",
      'Werkstatt importieren (JSON)'
    ),
    exportAtelier: ml(
      'Export the atelier (JSON)',
      "Exporter l'atelier (JSON)",
      'Werkstatt exportieren (JSON)'
    ),
    machines: ml('Symbols', 'Symboles', 'Symbole'),
    tiltUp: ml('Tilt up', 'Incliner vers le haut', 'Nach oben neigen'),
    tiltDown: ml('Tilt down', 'Incliner vers le bas', 'Nach unten neigen'),
    rotateLeft: ml('Rotate left', 'Pivoter à gauche', 'Nach links drehen'),
    rotateRight: ml('Rotate right', 'Pivoter à droite', 'Nach rechts drehen'),
    defaultView: ml('Default view', 'Vue par défaut', 'Standardansicht'),
    zoomIn: ml('Zoom in', 'Zoom avant', 'Vergrößern'),
    zoomOut: ml('Zoom out', 'Zoom arrière', 'Verkleinern'),
    presetTop: ml('Top view', 'Vue de dessus', 'Draufsicht'),
    presetFront: ml('Front view', 'Vue de face', 'Vorderansicht'),
    presetLeft: ml('Left side view', 'Vue de gauche', 'Ansicht von links'),
    presetRight: ml('Right side view', 'Vue de droite', 'Ansicht von rechts'),
    presetIso: ml('Isometric view', 'Vue isométrique', 'Isometrische Ansicht'),
    cameraModeToggle: ml(
      '3D view (perspective) / 2D (top)',
      'Vue 3D (perspective) / 2D (dessus)',
      '3D-Ansicht (Perspektive) / 2D (oben)'
    ),
    saveView: ml('Save the view', 'Enregistrer la vue', 'Ansicht speichern'),
    publicViews: ml('Public views', 'Vues publiques', 'Öffentliche Ansichten'),
    myViews: ml('My views', 'Mes vues', 'Meine Ansichten'),
    saveForMe: ml('Save for me', 'Sauver pour moi', 'Für mich speichern'),
    saveForAll: ml('Save for everyone', 'Sauver pour tous', 'Für alle speichern'),
    viewOptions: ml('View options', 'Options de la vue', 'Ansichtsoptionen'),
    defaultForMe: ml('Set as my default view', 'Définir comme ma vue par défaut', 'Als meine Standardansicht festlegen'),
    defaultForAll: ml(
      'Set as default view for everyone',
      'Définir comme vue par défaut pour tous',
      'Als Standardansicht für alle festlegen'
    ),
    defaultRemove: ml('No longer the default view', 'Ne plus utiliser par défaut', 'Nicht mehr als Standard verwenden'),
    updateView: ml(
      'Update with the current position and filters',
      'Mettre à jour avec la position et les filtres actuels',
      'Mit aktueller Position und Filtern aktualisieren'
    ),
    goToView: ml('Go to this view', 'Aller à cette vue', 'Zu dieser Ansicht gehen'),
    deleteViewHeading: ml('Delete the view', 'Supprimer la vue', 'Ansicht löschen'),
    rename: ml('Rename', 'Renommer', 'Umbenennen'),
    delete: ml('Delete', 'Supprimer', 'Löschen'),
    edit: ml('Edit', 'Éditer', 'Bearbeiten'),
    viewOnly: ml('View', 'Visualiser', 'Anzeigen'),
    close: ml('Close', 'Fermer', 'Schließen'),
    openDashboard: ml('Open the dashboard', 'Ouvrir le tableau de bord', 'Dashboard öffnen'),
    link: ml('Link', 'Lien', 'Link'),
    noInformation: ml('No information', 'Aucune information', 'Keine Informationen'),
    state: ml('State', 'État', 'Zustand'),
    stopCause: ml("Stop cause", "Cause d'arrêt", 'Stillstandsursache'),
    workOrder: ml('Current work order', 'OF en cours', 'Aktueller Fertigungsauftrag'),
    alarmCode: ml('Alarm code', 'Code alarme', 'Alarmcode'),
    operation: ml('Operation', 'Opération', 'Vorgang'),
    obsolescenceAli: ml('Obsolescence (ALI)', 'Obsolescence (ALI)', 'Obsoleszenz (ALI)'),
    confirmDeleteHeading: ml("Delete the atelier", "Supprimer l'atelier", 'Werkstatt löschen'),
    viewLabel: ml('View', 'Vue', 'Ansicht')
  },
  dpField: {
    browse: ml('Choose a datapoint', 'Choisir un datapoint', 'Datenpunkt auswählen'),
    clear: ml('Clear', 'Effacer', 'Leeren'),
    missing: ml('Datapoint not found', 'Datapoint introuvable', 'Datenpunkt nicht gefunden')
  },
  reasonDialog: {
    reason: ml('Reason (required)', 'Motif (obligatoire)', 'Grund (Pflichtfeld)'),
    cancel: ml('Cancel', 'Annuler', 'Abbrechen'),
    confirm: ml('Delete', 'Supprimer', 'Löschen')
  },
  create: {
    title: ml('New atelier', 'Nouvel atelier', 'Neue Werkstatt'),
    startTemplate: ml('Starting template', 'Modèle de départ', 'Ausgangsvorlage'),
    name: ml('Name', 'Nom', 'Name'),
    id: ml('Identifier', 'Identifiant', 'Bezeichner'),
    generateAuto: ml('Generate automatically', 'Générer automatiquement', 'Automatisch generieren'),
    idTaken: ml(
      'This identifier already exists — choose another one.',
      'Cet identifiant existe déjà — choisissez-en un autre.',
      'Dieser Bezeichner existiert bereits — wählen Sie einen anderen.'
    ),
    idHint: ml(
      'Used as the datapoint name (MachineFleet3D_<id>).',
      'Sert de nom du datapoint (MachineFleet3D_<id>).',
      'Wird als Datapoint-Name verwendet (MachineFleet3D_<id>).'
    ),
    cancel: ml('Cancel', 'Annuler', 'Abbrechen'),
    create: ml('Create', 'Créer', 'Erstellen'),
    defaultName: ml('New atelier', 'Nouvel atelier', 'Neue Werkstatt')
  },
  machineDash: {
    close: ml('Close', 'Fermer', 'Schließen'),
    processParams: ml('Process parameters', 'Paramètres Process', 'Prozessparameter'),
    alarmTracking: ml('Alarm tracking', 'Suivi Alarmes', 'Alarmverfolgung'),
    prevPeriod: ml('Previous period', 'Période précédente', 'Vorheriger Zeitraum'),
    nextPeriod: ml('Next period', 'Période suivante', 'Nächster Zeitraum'),
    period: ml('Period', 'Période', 'Zeitraum'),
    start: ml('Start', 'Début', 'Beginn'),
    end: ml('End', 'Fin', 'Ende'),
    noProcessParams: ml(
      'No process parameter configured.',
      'Aucun paramètre process configuré.',
      'Kein Prozessparameter konfiguriert.'
    ),
    ganttTitle: ml('Machine state Gantt', 'Gantt état machine', 'Gantt-Diagramm Maschinenzustand'),
    exportGanttCsv: ml('Export the Gantt (CSV)', 'Exporter le Gantt (CSV)', 'Gantt exportieren (CSV)'),
    historyNoInput: ml(
      'This machine’s state is not recorded: no input of its state mapping is bound (symbol configuration, « Data »). Without a state there is no Gantt and no stop — a stop cause alone makes no stop.',
      'L’état de cette machine n’est pas enregistré : aucune entrée de son mapping d’états n’est liée (configuration du symbole, « Données »). Sans état, ni Gantt ni arrêts : une cause seule ne fait pas un arrêt.',
      'Der Zustand dieser Maschine wird nicht aufgezeichnet: kein Eingang ihrer Zustandszuordnung ist verknüpft (Symbolkonfiguration, « Daten »). Ohne Zustand weder Gantt noch Stillstände — ein Grund allein ist kein Stillstand.'
    ),
    historyNotRecorded: ml(
      'This machine’s state is not recorded yet: Machine Fleet’s manager (kpiCalc) does not follow it — stopped, not declared in the project, or the symbol was added less than a minute ago.',
      'L’état de cette machine n’est pas encore enregistré : le manager de Machine Fleet (kpiCalc) ne la suit pas — arrêté, absent du projet, ou symbole ajouté il y a moins d’une minute.',
      'Der Zustand dieser Maschine wird noch nicht aufgezeichnet: der Manager von Machine Fleet (kpiCalc) verfolgt sie nicht — gestoppt, nicht im Projekt oder Symbol vor weniger als einer Minute hinzugefügt.'
    ),
    historyNotArchived: ml(
      'This machine’s state is recorded but not archived: Machine Fleet’s manager (kpiCalc) found no archive group — see its log.',
      'L’état de cette machine est enregistré mais pas archivé : le manager de Machine Fleet (kpiCalc) n’a trouvé aucun groupe d’archive — voir son journal.',
      'Der Zustand dieser Maschine wird aufgezeichnet, aber nicht archiviert: der Manager von Machine Fleet (kpiCalc) hat keine Archivgruppe gefunden — siehe sein Protokoll.'
    ),
    noHistory: ml(
      "No history data over the period.",
      "Aucune donnée d'historique sur la période.",
      'Keine Verlaufsdaten im Zeitraum.'
    ),
    tipStart: ml('Start:', 'Début :', 'Beginn:'),
    tipEnd: ml('End:', 'Fin :', 'Ende:'),
    tipDuration: ml('Duration:', 'Durée :', 'Dauer:'),
    tipCause: ml('Cause:', 'Cause :', 'Ursache:'),
    paretoTitle: ml('Pareto of stops', 'Pareto des arrêts', 'Pareto der Stillstände'),
    stopsTitle: ml('Stops', 'Liste des arrêts', 'Stillstände'),
    alarmDuration: ml('Duration', 'Durée', 'Dauer'),
    filterState: ml('State', 'État', 'Zustand'),
    filterCause: ml('Stop cause', "Cause d'arrêt", 'Stillstandsursache'),
    filterWorkOrder: ml('Work order', 'OF', 'Auftrag'),
    filterAlarmType: ml('Alarm type', "Type d'alarme", 'Alarmtyp'),
    stopsNone: ml('No stop over the period.', 'Aucun arrêt sur la période.', 'Kein Stillstand im Zeitraum.'),
    stopsStart: ml('Start', 'Début', 'Beginn'),
    stopsEnd: ml('End', 'Fin', 'Ende'),
    stopsDuration: ml('Duration', 'Durée', 'Dauer'),
    stopsCause: ml('Cause', 'Cause', 'Ursache'),
    stopsClass: ml('Class', 'Classe', 'Klasse'),
    classProduction: ml('production', 'production', 'Produktion'),
    exportStopsCsv: ml('Export the stops (CSV)', 'Exporter les arrêts (CSV)', 'Stillstände exportieren (CSV)'),
    exportParetoCsv: ml('Export the Pareto (CSV)', 'Exporter le Pareto (CSV)', 'Pareto exportieren (CSV)'),
    openAnalysisTitle: ml(
      "Open the stop-cause analysis filtered on this machine",
      "Ouvrir l'analyse des causes d'arrêts filtrée sur cette machine",
      'Stillstandsursachenanalyse für diese Maschine gefiltert öffnen'
    ),
    analyse: ml('Analyse', 'Analyser', 'Analysieren'),
    classPlanned: ml('planned', 'planifié', 'geplant'),
    classUnplanned: ml('unplanned', 'non planifié', 'ungeplant'),
    periodToday: ml('Today', "Aujourd'hui", 'Heute'),
    period24h: ml('24 hours', '24 heures', '24 Stunden'),
    period7d: ml('7 days', '7 jours', '7 Tage'),
    period30d: ml('30 days', '30 jours', '30 Tage'),
    periodWeek: ml('This week', 'Cette semaine', 'Diese Woche'),
    periodMonth: ml('This month', 'Ce mois', 'Dieser Monat'),
    periodCustom: ml('Custom…', 'Personnalisé…', 'Benutzerdefiniert…'),
    paretoTopAll: ml('All', 'Tous', 'Alle'),
    metricDowntime: ml('Cumulated downtime', "Temps d'arrêt cumulé", 'Kumulierte Stillstandszeit'),
    metricFrequency: ml('Stop frequency', "Fréquence d'arrêt", 'Stillstandshäufigkeit'),
    classOptUnplanned: ml('Unplanned stops', 'Arrêts non planifiés', 'Ungeplante Stillstände'),
    classOptPlanned: ml('Planned stops', 'Arrêts planifiés', 'Geplante Stillstände'),
    // CSV column headers (Gantt export)
    csvStart: ml('Start', 'Début', 'Beginn'),
    csvEnd: ml('End', 'Fin', 'Ende'),
    csvState: ml('State', 'État', 'Zustand'),
    csvStopCause: ml('Stop cause', "Cause d'arrêt", 'Stillstandsursache'),
    // CSV column headers (Pareto export)
    csvCause: ml('Cause', 'Cause', 'Ursache'),
    csvClassification: ml('Classification', 'Classification', 'Klassifizierung'),
    csvDowntimeSec: ml("Downtime (s)", "Temps d'arrêt (s)", 'Stillstandszeit (s)'),
    csvDowntime: ml("Downtime", "Temps d'arrêt", 'Stillstandszeit'),
    csvOccurrences: ml('Occurrences', 'Occurrences', 'Vorkommen'),
    csvCumulPct: ml('Cumulative %', 'Cumul %', 'Kumuliert %'),
    declaredLabel: ml('Declared state', 'État déclaré', 'Gemeldeter Zustand'),
    declaredNone: ml('None', 'Aucun', 'Keiner'),
    declareHeading: ml("Declare the machine’s state", 'Déclarer l’état de la machine', 'Maschinenzustand melden'),
    declareConfirm: ml('Declare', 'Déclarer', 'Melden'),
    declareFailed: ml(
      'The declared state could not be saved: the role "Declare a machine’s state" is needed, and Machine Fleet’s manager (kpiCalc) must have created the machine’s datapoint.',
      'L’état déclaré n’a pas pu être enregistré : il faut le rôle « Déclarer l’état d’une machine », et que le manager de Machine Fleet (kpiCalc) ait créé le datapoint de la machine.',
      'Der gemeldete Zustand konnte nicht gespeichert werden: Die Rolle „Maschinenzustand melden“ ist nötig, und der Manager von Machine Fleet (kpiCalc) muss den Datenpunkt der Maschine angelegt haben.'
    )
  },
  machineDialog: {
    importMachine: ml(
      'Import the symbol (JSON)',
      'Importer le symbole (JSON)',
      'Symbol importieren (JSON)'
    ),
    exportMachine: ml(
      'Export the symbol (JSON)',
      'Exporter le symbole (JSON)',
      'Symbol exportieren (JSON)'
    ),
    cancel: ml('Cancel', 'Annuler', 'Abbrechen'),
    close: ml('Close', 'Fermer', 'Schließen'),
    save: ml('Save', 'Enregistrer', 'Speichern'),
    tabGeneral: ml('General', 'Général', 'Allgemein'),
    tabStateProduction: ml('State & production', 'État & production', 'Zustand & Produktion'),
    tabParams: ml('Parameters', 'Paramètres', 'Parameter'),
    tabDashboard: ml('Dashboard', 'Dashboard', 'Dashboard'),
    tabArchiving: ml('Archiving', 'Archivage', 'Archivierung'),
    tabKpi: ml('KPI', 'KPI', 'KPI'),
    tabDisplay: ml('Display', 'Affichage', 'Anzeige'),
    backendUnavailable: ml('Backend unavailable.', 'Backend indisponible.', 'Backend nicht verfügbar.'),
    archivingEmpty: ml(
      "No linked datapoint or configured KPI. First configure the DPs / KPIs in the other tabs.",
      "Aucun datapoint lié ni KPI configuré. Configurez d'abord les DP / KPI dans les autres onglets.",
      'Kein verknüpfter Datenpunkt oder konfigurierter KPI. Konfigurieren Sie zuerst die DPs / KPIs in den anderen Registerkarten.'
    ),
    noArchiveGroup: ml(
      "No active archive group discovered (type _NGA_Group).",
      "Aucun groupe d'archive actif découvert (type _NGA_Group).",
      'Keine aktive Archivgruppe gefunden (Typ _NGA_Group).'
    ),
    archivingDpsTitle: ml(
      'NGA archiving of datapoints',
      'Archivage NGA des datapoints',
      'NGA-Archivierung der Datenpunkte'
    ),
    archivingDpsHint: ml(
      "Enable archiving and choose an archive group to historise these datapoints (machine state, stop cause, parameters…).",
      "Activez l'archivage et choisissez un groupe d'archive pour historiser ces datapoints (état machine, cause d'arrêt, paramètres…).",
      'Aktivieren Sie die Archivierung und wählen Sie eine Archivgruppe, um diese Datenpunkte zu historisieren (Maschinenzustand, Stillstandsursache, Parameter…).'
    ),
    archivingKpiTitle: ml(
      'Archiving of real-time KPIs',
      'Archivage des KPI temps réel',
      'Archivierung der Echtzeit-KPIs'
    ),
    archivingKpiHint: ml(
      "Enables archiving of the value computed by the manager (to trace curves) and chooses the archive group.",
      "Active l'archivage de la valeur calculée par le manager (pour tracer des courbes) et choisit le groupe d'archive.",
      'Aktiviert die Archivierung des vom Manager berechneten Werts (zum Zeichnen von Kurven) und wählt die Archivgruppe.'
    ),
    kpiValueComputed: ml(
      'Computed KPI value (curves)',
      'Valeur KPI calculée (courbes)',
      'Berechneter KPI-Wert (Kurven)'
    ),
    kpiRealtimeTitle: ml(
      'Real-time KPI (server computation, archived)',
      'KPI temps réel (calcul serveur, archivés)',
      'Echtzeit-KPI (Serverberechnung, archiviert)'
    ),
    kpiRealtimeHint: ml(
      "Each KPI is computed server-side (kpiCalc manager) over a sliding window and written to an archived datapoint — which lets you trace curves. Choose the type (the formula follows from it), the aggregation period and the refresh frequency.",
      "Chaque KPI est calculé côté serveur (manager kpiCalc) sur une fenêtre glissante et écrit dans un datapoint archivé — ce qui permet d'en tracer des courbes. Choisissez le type (la formule en découle), la période d'agrégation et la fréquence d'actualisation.",
      'Jeder KPI wird serverseitig (kpiCalc-Manager) über ein gleitendes Fenster berechnet und in einen archivierten Datenpunkt geschrieben — wodurch sich Kurven zeichnen lassen. Wählen Sie den Typ (die Formel ergibt sich daraus), den Aggregationszeitraum und die Aktualisierungsfrequenz.'
    ),
    addKpi: ml('Add a KPI', 'Ajouter un KPI', 'KPI hinzufügen'),
    noKpi: ml('No KPI configured.', 'Aucun KPI configuré.', 'Kein KPI konfiguriert.'),
    manageThresholds: ml(
      'Manage thresholds (colours)…',
      'Gérer les seuils (couleurs)…',
      'Schwellenwerte verwalten (Farben)…'
    ),
    removeKpi: ml('Remove this KPI', 'Retirer ce KPI', 'Diesen KPI entfernen'),
    kpiTypeLabel: ml(
      'Type (determines the formula)',
      'Type (détermine la formule)',
      'Typ (bestimmt die Formel)'
    ),
    kpiNameOptional: ml('Name (optional)', 'Nom (optionnel)', 'Name (optional)'),
    kpiWindowLabel: ml(
      'Aggregation period (sliding window)',
      "Période d'agrégation (fenêtre glissante)",
      'Aggregationszeitraum (gleitendes Fenster)'
    ),
    kpiRefreshLabel: ml('Refresh (min)', 'Actualisation (min)', 'Aktualisierung (Min.)'),
    kpiThresholdsLabel: ml('Thresholds (colours)', 'Seuils (couleurs)', 'Schwellenwerte (Farben)'),
    identity: ml('Identity', 'Identité', 'Identität'),
    fieldName: ml('Name', 'Nom', 'Name'),
    nameRequired: ml('Name required', 'Nom obligatoire', 'Name erforderlich'),
    nameTaken: ml('Name already used in this atelier', 'Nom déjà utilisé dans cet atelier', 'Name in diesem Atelier bereits vergeben'),
    fieldType: ml('Type', 'Type', 'Typ'),
    processLabel: ml(
      'Process (parameter set of the machine simulator)',
      'Métier (jeu de paramètres du simulateur machines)',
      'Gewerk (Parametersatz des Maschinensimulators)'
    ),
    fieldLoc: ml('Location (e.g. C7)', 'Emplacement (ex. C7)', 'Standort (z. B. C7)'),
    fieldHeight: ml('Height', 'Hauteur', 'Höhe'),
    appearance: ml('Appearance', 'Apparence', 'Erscheinungsbild'),
    rotationLabel: ml('Rotation (vertical axis)', 'Rotation (axe vertical)', 'Drehung (vertikale Achse)'),
    colour: ml('Colour', 'Couleur', 'Farbe'),
    defaultColour: ml('Default colour', 'Couleur par défaut', 'Standardfarbe'),
    showInScene: ml(
      'Show the machine in the 3D scene',
      'Afficher la machine dans la scène 3D',
      'Maschine in der 3D-Szene anzeigen'
    ),
    showName: ml('Show its name over it', 'Afficher son nom au-dessus', 'Namen darüber anzeigen'),
    displayTitle: ml('Display (popup & dashboard)', 'Affichage (popup & tableau de bord)', 'Anzeige (Popup & Dashboard)'),
    displayHint: ml(
      "For each piece of information (state, production tracking, parameters and KPI), choose its visibility in the popup (on click), and set its display order with the arrows. \"Dashboard\": the process parameters shown as cards on the machine dashboard; the context (article, contract, identities, work order, operation) and the TRS are always shown there.",
      "Pour chaque information (état, suivi de production, paramètres et KPI), choisissez sa visibilité dans le popup (au clic), et réglez son ordre d'affichage avec les flèches. « Tableau de bord » : les paramètres process affichés en cartes dans le tableau de bord de la machine ; le contexte (article, contrat, identifiants, OF, opération) et le TRS y sont toujours affichés.",
      'Wählen Sie für jede Information (Zustand, Produktionsverfolgung, Parameter und KPI) ihre Sichtbarkeit im Popup (beim Klick) und stellen Sie die Anzeigereihenfolge mit den Pfeilen ein. „Dashboard“: die Prozessparameter, die als Karten im Maschinen-Dashboard erscheinen; Kontext (Artikel, Vertrag, Kennungen, Auftrag, Vorgang) und OEE werden dort immer angezeigt.'
    ),
    displayFull: ml(
      'At most 10 lines: untick another one first.',
      "10 lignes au plus",
      'Höchstens 10 Zeilen: zuerst eine andere abwählen.'
    ),
    colInformation: ml('Information', 'Information', 'Information'),
    colPopup: ml('Popup', 'Popup', 'Popup'),
    colDashboard: ml('Dashboard', 'Tableau de bord', 'Dashboard'),
    colOrder: ml('Order', 'Ordre', 'Reihenfolge'),
    moveUp: ml('Move up', 'Monter', 'Nach oben'),
    moveDown: ml('Move down', 'Descendre', 'Nach unten'),
    portiqueDimensions: ml('Gantry dimensions', 'Dimensions du portique', 'Portalabmessungen'),
    span: ml('Span', 'Portée', 'Spannweite'),
    height: ml('Height', 'Hauteur', 'Höhe'),
    pillars: ml('Pillars', 'Piliers', 'Stützen'),
    tableDiameter: ml(
      'Rotary table diameter',
      'Diamètre de la table rotative',
      'Durchmesser des Drehtisches'
    ),
    basculeurDimensions: ml('Tilter dimensions', 'Dimensions du basculeur', 'Kipper-Abmessungen'),
    width: ml('Width', 'Largeur', 'Breite'),
    depth: ml('Depth', 'Profondeur', 'Tiefe'),
    tiltDpLabel: ml(
      'Tilt-angle DP (°, 0 = flat)',
      'DP angle de basculement (°, 0 = à plat)',
      'Kippwinkel-DP (°, 0 = flach)'
    ),
    tiltInvert: ml(
      "Invert the animation angle (0 ↔ 90)",
      "Inverser l'angle d'animation (0 ↔ 90)",
      'Animationswinkel umkehren (0 ↔ 90)'
    ),
    billboardTitle: ml('Icon (billboard)', 'Icône (billboard)', 'Symbol (Billboard)'),
    billboardHint: ml(
      "Choose a library, then the icon representing this station (or import some via the catalog).",
      "Choisissez une bibliothèque, puis l'icône représentant ce poste (ou importez-en via le catalogue).",
      'Wählen Sie eine Bibliothek und dann das Symbol für diesen Arbeitsplatz (oder importieren Sie welche über den Katalog).'
    ),
    library: ml('Library', 'Bibliothèque', 'Bibliothek'),
    manageCatalog: ml('Manage the catalog…', 'Gérer le catalogue…', 'Katalog verwalten…'),
    size: ml('Size', 'Taille', 'Größe'),
    semifabBuiltin: ml('SemiFab (built-in)', 'SemiFab (intégrée)', 'SemiFab (integriert)'),
    importedNoLibrary: ml(
      'Imported (no library)',
      'Importées (sans bibliothèque)',
      'Importiert (ohne Bibliothek)'
    ),
    noResourceInLibrary: ml(
      'No resource in this library.',
      'Aucune ressource dans cette bibliothèque.',
      'Keine Ressource in dieser Bibliothek.'
    ),
    glbTitle: ml('3D model (GLB)', 'Modèle 3D (GLB)', '3D-Modell (GLB)'),
    glbResource: ml('GLB resource', 'Ressource GLB', 'GLB-Ressource'),
    manage: ml('Manage', 'Gérer', 'Verwalten'),
    glbEmpty: ml(
      'No resource — click « Manage » to import a GLB model.',
      'Aucune ressource — cliquez « Gérer » pour importer un modèle GLB.',
      'Keine Ressource — klicken Sie auf « Verwalten », um ein GLB-Modell zu importieren.'
    ),
    machineState: ml('Machine state', 'État machine', 'Maschinenzustand'),
    commLabel: ml('Communication', 'Communication', 'Kommunikation'),
    stopCauseLabel: ml('Stop cause', "Cause d'arrêt", 'Stillstandsursache'),
    workOrderLabel: ml('Current work order', 'OF en cours', 'Aktueller Fertigungsauftrag'),
    alarmCodeLabel: ml('Alarm code', 'Code alarme', 'Alarmcode'),
    operationLabel: ml('Operation', 'Opération', 'Vorgang'),
    tiltAngleLabel: ml('Tilt angle', 'Angle basculement', 'Kippwinkel'),
    stateDpLabel: ml('State datapoint', "Datapoint d'état", 'Zustands-Datenpunkt'),
    stateMappingLabel: ml('State mapping', "Mapping d'état", 'Zustandszuordnung'),
    declaredStateLabel: ml('State declared by an operator', 'État déclaré par l’opérateur', 'Vom Bediener gemeldeter Zustand'),
    declaredStateHint: ml(
      'An operator holding the role "Declare a machine’s state" sets it from the machine dashboard (with a reason, traced); the rules of the mapping test it as the input "State declared by an operator".',
      'Un opérateur qui a le rôle « Déclarer l’état d’une machine » le choisit depuis le tableau de bord de la machine (avec un motif, tracé) ; les règles de la mapping le testent comme l’entrée « État déclaré par l’opérateur ».',
      'Ein Bediener mit der Rolle „Maschinenzustand melden“ setzt ihn im Maschinen-Dashboard (mit Begründung, protokolliert); die Regeln der Zuordnung prüfen ihn als Eingang „Vom Bediener gemeldeter Zustand“.'
    ),
    mappingInputsHint: ml(
      'The datapoint of each input of the chosen mapping (its rules test them).',
      'Le datapoint de chaque entrée de la mapping choisie (ses règles les testent).',
      'Der Datenpunkt jedes Eingangs der gewählten Zuordnung (ihre Regeln prüfen sie).'
    ),
    manageStateMappings: ml(
      "Manage state mappings…",
      "Gérer les mappings d'état…",
      'Zustandszuordnungen verwalten…'
    ),
    commDpLabel: ml(
      "Communication DP (bool, or int: 0 = offline, ≥ 1 = connected)",
      "DP communication (bool, ou int : 0 = hors ligne, ≥ 1 = connectée)",
      'Kommunikations-DP (bool oder int: 0 = offline, ≥ 1 = verbunden)'
    ),
    aliTitle: ml(
      'Asset Lifecycle Intelligence (obsolescence)',
      'Asset Lifecycle Intelligence (obsolescence)',
      'Asset Lifecycle Intelligence (Obsoleszenz)'
    ),
    aliHint: ml(
      "Link this machine to an ALI module asset to display its obsolescence/risk score. Then enable « Obsolescence (ALI) » in the Display tab.",
      "Liez cette machine à un asset du module ALI pour afficher son score d'obsolescence/risque. Activez ensuite « Obsolescence (ALI) » dans l'onglet Affichage.",
      'Verknüpfen Sie diese Maschine mit einem Asset des ALI-Moduls, um ihren Obsoleszenz-/Risikowert anzuzeigen. Aktivieren Sie anschließend « Obsoleszenz (ALI) » in der Registerkarte Anzeige.'
    ),
    aliEmpty: ml(
      "No ALI asset found (Asset Lifecycle module not installed, empty inventory or backend unavailable).",
      "Aucun asset ALI trouvé (module Asset Lifecycle non installé, inventaire vide ou backend indisponible).",
      'Kein ALI-Asset gefunden (Asset-Lifecycle-Modul nicht installiert, leeres Inventar oder Backend nicht verfügbar).'
    ),
    aliLinkedAsset: ml('Linked ALI asset', 'Asset ALI lié', 'Verknüpftes ALI-Asset'),
    production: ml('Production tracking', 'Suivi production', 'Produktionsverfolgung'),
    stopCauseDpLabel: ml('Stop-cause DP', "DP cause d'arrêt", 'Stillstandsursache-DP'),
    causeSourcesLabel: ml('Other stop-cause DPs, by priority', "Autres DP de cause d'arrêt, par priorité", 'Weitere Stillstandsursache-DPs, nach Priorität'),
    causeSourcesHint: ml(
      'The cause in progress is the first one that is not empty: the DP above, then these in order.',
      'La cause en cours est la première non vide : le DP ci-dessus, puis ceux-ci dans l’ordre.',
      'Die laufende Ursache ist die erste nicht leere: der DP oben, dann diese der Reihe nach.'
    ),
    addCauseSource: ml('Add a cause DP', 'Ajouter un DP de cause', 'Ursachen-DP hinzufügen'),
    removeCauseSource: ml('Remove this cause DP', 'Retirer ce DP de cause', 'Diesen Ursachen-DP entfernen'),
    workOrderDpLabel: ml('Current work order DP', "DP OF en cours", 'DP aktueller Fertigungsauftrag'),
    alarmCodeDpLabel: ml('Alarm code DP', 'DP code alarme', 'DP Alarmcode'),
    operationDpLabel: ml('Current operation DP', "DP opération en cours", 'DP aktueller Vorgang'),
    minStopLabel: ml('Minimum stop (s)', "Délai minimal d'arrêt (s)", 'Mindest-Stillstand (s)'),
    minStopHint: ml(
      'A shorter stop counts as production: not in the Gantt, the stops or the TRS',
      'Arrêt plus court : compté en production, hors Gantt, arrêts et TRS',
      'Ein kürzerer Stillstand zählt als Produktion: weder im Gantt, noch bei den Stillständen, noch in der OEE'
    ),
    dashboardMachine: ml('Machine dashboard', 'Dashboard machine', 'Maschinen-Dashboard'),
    dashboardModeLabel: ml(
      'Dashboard opened from the machine card',
      'Tableau de bord ouvert depuis la fiche machine',
      'Vom Maschinenkarte geöffnetes Dashboard'
    ),
    dashboardDefaultHint: ml(
      "The built-in machine dashboard (Process parameters, alarm tracking, KPI: state Gantt + Pareto of stops) is shown, contextualised with this machine. No configuration required.",
      "Le tableau de bord machine intégré (Paramètres process, suivi alarmes, KPI : Gantt état + Pareto des arrêts) s'affiche, contextualisé avec cette machine. Aucune configuration requise.",
      'Das integrierte Maschinen-Dashboard (Prozessparameter, Alarmverfolgung, KPI: Zustands-Gantt + Pareto der Stillstände) wird kontextbezogen zu dieser Maschine angezeigt. Keine Konfiguration erforderlich.'
    ),
    dashboardLinkedLabel: ml(
      'Linked WinCC OA dashboard',
      'Dashboard WinCC OA lié',
      'Verknüpftes WinCC OA Dashboard'
    ),
    dashboardNumberLabel: ml('Dashboard number', 'Numéro de dashboard', 'Dashboard-Nummer'),
    createDashboard: ml(
      'Create a dashboard for this machine',
      'Créer un dashboard pour cette machine',
      'Ein Dashboard für diese Maschine erstellen'
    ),
    exportParamsTitleDisabled: ml(
      'Select a dashboard first',
      'Sélectionnez d’abord un dashboard',
      'Wählen Sie zuerst ein Dashboard'
    ),
    exportParamsTitle: ml(
      'Export the configured parameters',
      'Exporter les paramètres configurés',
      'Konfigurierte Parameter exportieren'
    ),
    exportParams: ml(
      'Export parameters (State + KPI)',
      'Exporter les paramètres (État + KPI)',
      'Parameter exportieren (Zustand + KPI)'
    ),
    externalLinks: ml('External links (URL)', 'Liens externes (URL)', 'Externe Links (URL)'),
    addLink: ml('Add a link', 'Ajouter un lien', 'Link hinzufügen'),
    noExternalLink: ml('No external link.', 'Aucun lien externe.', 'Kein externer Link.'),
    removeLink: ml('Remove this link', 'Retirer ce lien', 'Diesen Link entfernen'),
    buttonLabel: ml('Button label', 'Libellé du bouton', 'Schaltflächenbeschriftung'),
    buttonIcon: ml('Button icon', 'Icône du bouton', 'Schaltflächensymbol'),
    chooseEllipsis: ml('Choose…', 'Choisir…', 'Auswählen…'),
    urlLabel: ml('URL (https://…)', 'URL (https://…)', 'URL (https://…)'),
    urlPlaceholder: ml(
      'https://example.com/dashboard',
      'https://exemple.com/tableau-de-bord',
      'https://beispiel.de/dashboard'
    ),
    appLinks: ml('Links of the application', "Liens de l'application", 'Links der Anwendung'),
    appLinksHint: ml(
      'Up to 3 links to pages of the application appear as buttons in the machine card (popup); each opens in the application. Address: a route (#/…) or a path of this server (/…).',
      "3 liens au plus, en boutons de la fiche machine, ouverts dans l'application · adresse : route (#/…) ou chemin du serveur (/…)",
      'Bis zu 3 Links zu Seiten der Anwendung erscheinen als Schaltflächen in der Maschinenkarte (Popup); jeder öffnet sich in der Anwendung. Adresse: eine Route (#/…) oder ein Pfad dieses Servers (/…).'
    ),
    appUrlLabel: ml('Address (#/… or /…)', 'Adresse (#/… ou /…)', 'Adresse (#/… oder /…)'),
    appUrlPlaceholder: ml('#/alarmes', '#/alarmes', '#/alarmes'),
    appUrlInvalid: ml(
      'Not an address of the application: the link is not shown.',
      "Adresse hors application : lien non affiché",
      'Keine Adresse der Anwendung: Der Link wird nicht angezeigt.'
    ),
    cardTags: ml('Tags in this atelier', 'Étiquettes dans cette carte', 'Tags in diesem Atelier'),
    cardTagsHint: ml(
      'Free tags put on the machine in this atelier, separated by commas; they are filters of the views.',
      'Étiquettes libres de la machine dans cet atelier, séparées par des virgules · filtres des vues',
      'Freie Tags der Maschine in diesem Atelier, durch Kommas getrennt; sie dienen als Filter der Ansichten.'
    ),
    paramsTitle: ml('Parameters', 'Paramètres', 'Parameter'),
    addParam: ml('Add a parameter', 'Ajouter un paramètre', 'Parameter hinzufügen'),
    paramLabel: ml('Label', 'Libellé', 'Bezeichnung'),
    paramUnit: ml('Unit', 'Unité', 'Einheit'),
    defaultParamName: ml('Parameter', 'Paramètre', 'Parameter'),
    paramFixed: ml('Fixed value', 'Valeur fixe', 'Fester Wert'),
    paramFixedTitle: ml(
      'This row shows a fixed value, not a datapoint',
      "Cette ligne montre une valeur fixe, pas un datapoint",
      'Diese Zeile zeigt einen festen Wert, keinen Datenpunkt'
    ),
    paramLiveTitle: ml('Current value', 'Valeur actuelle', 'Aktueller Wert'),
    delete: ml('Delete', 'Supprimer', 'Löschen'),
    editTitlePrefix: ml('Symbol', 'Symbole', 'Symbol')
  },
  opening: {
    modeTitle: ml('Opening view', "Vue d'ouverture", 'Eröffnungsansicht'),
    modeHint: ml(
      'Used when the atelier opens without a default viewpoint (neither the user’s nor the atelier’s public one). The camera frames the placed symbols (the floor when there is none).',
      'Utilisée quand l’atelier s’ouvre sans vue par défaut (ni celle de l’utilisateur, ni la vue publique de l’atelier). La caméra cadre les symboles placés (le sol s’il n’y en a aucun).',
      'Gilt, wenn die Werkstatt ohne Standardansicht geöffnet wird (weder die des Benutzers noch die öffentliche der Werkstatt). Die Kamera rahmt die platzierten Symbole (den Boden, wenn keines platziert ist).'
    ),
    plan: ml('Plan', 'Plan', 'Grundriss'),
    planText: ml('Straight down, as the 2D mode. The layout, without relief.', 'Vue de dessus, comme le mode 2D. L’implantation, sans relief.', 'Senkrecht von oben, wie der 2D-Modus. Das Layout, ohne Relief.'),
    tilted: ml('Tilted plan, perspective', 'Plan incliné, perspective', 'Geneigter Grundriss, perspektivisch'),
    tiltedText: ml(
      'Above the plan, tilted towards the back: the front at the bottom, the back recedes. Opens in 3D.',
      'Au-dessus du plan, basculé vers le fond : l’avant en bas, le fond fuit. S’ouvre en 3D.',
      'Über dem Grundriss, nach hinten geneigt: vorne unten, hinten fluchtend. Öffnet in 3D.'
    ),
    tiltedOrtho: ml('Tilted plan, no perspective', 'Plan incliné, sans perspective', 'Geneigter Grundriss, ohne Perspektive'),
    tiltedOrthoText: ml(
      'Same tilt, distances to the plan’s scale. Opens in 2D: zoom and pan, no rotation.',
      'Même inclinaison, distances à l’échelle du plan. S’ouvre en 2D : zoom et déplacement, sans rotation.',
      'Gleiche Neigung, Abstände maßstäblich. Öffnet in 2D: Zoomen und Verschieben, ohne Drehen.'
    ),
    tilt: ml('Tilt towards the back', 'Inclinaison vers l’arrière', 'Neigung nach hinten'),
    margin: ml('Margin', 'Marge', 'Rand'),
    front: ml('Front side of the building', 'Côté « avant » du bâtiment', 'Vorderseite des Gebäudes'),
    frontHint: ml('Where the camera stands (the entrance), at the bottom of the screen.', 'Là où se tient la caméra (l’entrée), en bas de l’écran.', 'Wo die Kamera steht (der Eingang), unten am Bildschirm.'),
    frontSouth: ml('Entrance (south)', 'Entrée (sud)', 'Eingang (Süd)'),
    frontEast: ml('East', 'Est', 'Ost'),
    frontNorth: ml('North', 'Nord', 'Nord'),
    frontWest: ml('West', 'Ouest', 'West'),
    dragHint: ml('Drag up or down on the preview (or arrow keys) to set the tilt.', 'Glisse vers le haut ou le bas sur l’aperçu (ou flèches) pour régler l’inclinaison.', 'Auf der Vorschau nach oben/unten ziehen (oder Pfeiltasten), um die Neigung einzustellen.'),
    previewLabel: ml('Preview', 'Aperçu', 'Vorschau'),
    samples: ml('Try it on', 'Essayer sur', 'Ausprobieren an'),
    sampleCluster: ml('Example: compact cluster', 'Exemple : îlot compact', 'Beispiel: kompakte Insel'),
    sampleLine: ml('Example: long line', 'Exemple : ligne longue', 'Beispiel: lange Linie'),
    sampleFull: ml('Example: full atelier', 'Exemple : atelier plein', 'Beispiel: volle Werkstatt'),
    symbols: ml('symbols', 'symboles', 'Symbole'),
    noWebgl: ml('Preview unavailable (WebGL).', 'Aperçu indisponible (WebGL).', 'Vorschau nicht verfügbar (WebGL).'),
    atelierTitle: ml("Opening view of this atelier", "Vue d'ouverture de cet atelier", 'Eröffnungsansicht dieser Werkstatt'),
    useModule: ml('Use the module’s setting', 'Utiliser le réglage du module', 'Einstellung des Moduls verwenden'),
    own: ml('Setting specific to this atelier', 'Réglage propre à cet atelier', 'Eigene Einstellung dieser Werkstatt'),
    priority: ml(
      'Opening order: the user’s default viewpoint, the atelier’s public one, this setting, the module’s.',
      'Ordre à l’ouverture : la vue par défaut de l’utilisateur, la vue publique de l’atelier, ce réglage, celui du module.',
      'Reihenfolge beim Öffnen: Standardansicht des Benutzers, öffentliche der Werkstatt, diese Einstellung, die des Moduls.'
    ),
    apply: ml('Apply', 'Appliquer', 'Übernehmen'),
    cancel: ml('Cancel', 'Annuler', 'Abbrechen'),
    readOnly: ml('Read-only: your role does not allow this change.', 'Lecture seule : votre rôle ne permet pas ce changement.', 'Nur lesen: Ihre Rolle erlaubt diese Änderung nicht.'),
    saveFailed: ml('The module settings could not be saved.', 'Les paramètres du module n’ont pas pu être enregistrés.', 'Die Moduleinstellungen konnten nicht gespeichert werden.')
  },
  valueAnim: {
    title: ml('Animations following a value', 'Animations suivant une valeur', 'Animationen nach einem Wert'),
    hint: ml(
      'The value of a datapoint sets where the animation is: its minimum the first frame, its maximum the last (a door that opens, a carriage, a tilt). The range is the same for every symbol of the model; each symbol reads its own datapoint. A state no longer plays it.',
      "La valeur d'un datapoint fixe où en est l'animation : son minimum la première image, son maximum la dernière (une porte qui s'ouvre, un chariot, une inclinaison). La plage vaut pour tous les symboles du modèle ; chaque symbole lit son propre datapoint. Un état ne la joue plus.",
      'Der Wert eines Datenpunkts bestimmt, wo die Animation steht: sein Minimum das erste Bild, sein Maximum das letzte (eine Tür, ein Wagen, eine Neigung). Der Bereich gilt für alle Symbole des Modells; jedes Symbol liest seinen eigenen Datenpunkt. Ein Zustand spielt sie nicht mehr.'
    ),
    add: ml('Make an animation follow a value…', 'Faire suivre une valeur à une animation…', 'Eine Animation einem Wert folgen lassen…'),
    remove: ml('Back to the states', 'Rendre aux états', 'Zurück zu den Zuständen'),
    dp: ml('Datapoint of this symbol', 'Datapoint de ce symbole', 'Datenpunkt dieses Symbols'),
    min: ml('Value at the first frame', 'Valeur à la première image', 'Wert beim ersten Bild'),
    max: ml('Value at the last frame', 'Valeur à la dernière image', 'Wert beim letzten Bild'),
    now: ml('Value now:', 'Valeur actuelle :', 'Aktueller Wert:'),
    try: ml('Try it out', 'Essayer', 'Ausprobieren'),
    tryStop: ml('Back to the value', 'Revenir à la valeur', 'Zurück zum Wert')
  },
  modelBox: {
    title: ml('Model box', 'Boîte du modèle', 'Modellbox'),
    hint: ml(
      'What is clicked and laid out on the floor of this 3D model, drawn around the symbol. Applies to every symbol with this model in the atelier.',
      'Ce qui se clique et compte sur le sol de ce modèle 3D, tracé autour du symbole. Vaut pour tous les symboles de ce modèle dans l’atelier.',
      'Was von diesem 3D-Modell angeklickt wird und auf dem Boden zählt, um das Symbol gezeichnet. Gilt für alle Symbole mit diesem Modell in der Werkstatt.'
    ),
    sourceModel: ml('The whole model', 'Le modèle entier', 'Das ganze Modell'),
    sourceGlb: ml(
      'The model’s mf-footprint object',
      'L’objet mf-footprint du modèle',
      'Das Objekt mf-footprint des Modells'
    ),
    sourceAtelier: ml('Set in this atelier', 'Réglée dans cet atelier', 'In dieser Werkstatt eingestellt'),
    height: ml('Height (m)', 'Hauteur (m)', 'Höhe (m)'),
    offsetX: ml('Offset X (m)', 'Décalage X (m)', 'Versatz X (m)'),
    offsetZ: ml('Offset Z (m)', 'Décalage Z (m)', 'Versatz Z (m)'),
    reset: ml('Back to the model’s box', 'Revenir à la boîte du modèle', 'Zurück zur Box des Modells')
  },
  edit: {
    start: ml('Edit', 'Éditer', 'Bearbeiten'),
    startHint: ml('Edit the atelier', "Éditer l'atelier", 'Werkstatt bearbeiten'),
    mode: ml('Edit mode', 'Mode édition', 'Bearbeitungsmodus'),
    reserved: ml('Atelier reserved for you.', 'Atelier réservé pour vous.', 'Werkstatt für Sie reserviert.'),
    autoSave: ml(
      'Changes are saved as you make them.',
      'Les modifications sont enregistrées au fur et à mesure.',
      'Änderungen werden laufend gespeichert.'
    ),
    done: ml('Done', 'Terminer', 'Fertig'),
    tools: ml('Tools', 'Outils', 'Werkzeuge'),
    toolSelect: ml('Select and move', 'Sélectionner et déplacer', 'Auswählen und verschieben'),
    selectHint: ml(
      'Click a symbol to set it up, drag it to move it',
      'Cliquez sur un symbole pour le régler, glissez-le pour le déplacer',
      'Symbol anklicken zum Einstellen, ziehen zum Verschieben'
    ),
    tabSymbol: ml('Symbol', 'Symbole', 'Symbol'),
    tabAtelier: ml('Atelier', 'Atelier', 'Werkstatt'),
    tabDisplay: ml('Display', 'Affichage', 'Anzeige'),
    tabLibrary: ml('Library', 'Bibliothèque', 'Bibliothek'),
    tabFile: ml('File', 'Fichier', 'Datei'),
    swapSide: ml('Move to the other side', 'Changer de côté', 'Auf die andere Seite'),
    closePanel: ml('Close the panel', 'Replier le panneau', 'Bereich schließen'),
    resize: ml('Drag to set the width', 'Glisser pour régler la largeur', 'Ziehen, um die Breite einzustellen'),
    noSymbol: ml(
      'Click a symbol in the scene to show its settings.',
      'Cliquez sur un symbole dans la scène pour afficher ses réglages.',
      'Klicken Sie in der Szene auf ein Symbol, um seine Einstellungen anzuzeigen.'
    ),
    stateData: ml('State and data', 'État et données', 'Zustand und Daten'),
    mapping: ml('State mapping', "Mapping d'état", 'Zustandszuordnung'),
    editState: ml('Edit state and data…', 'Modifier état et données…', 'Zustand und Daten bearbeiten…'),
    animations: ml('Animations', 'Animations', 'Animationen'),
    animHint: ml(
      'What the 3D model plays in each state. Applies to every machine with this model and this state mapping.',
      "Ce que joue le modèle 3D dans chaque état. Vaut pour toutes les machines qui ont ce modèle et ce mapping d'état.",
      'Was das 3D-Modell in jedem Zustand abspielt. Gilt für alle Maschinen mit diesem Modell und dieser Zustandszuordnung.'
    ),
    animNone: ml(
      'This 3D model has no animation.',
      "Ce modèle 3D ne contient pas d'animation.",
      'Dieses 3D-Modell enthält keine Animation.'
    ),
    animAuto: ml('Automatic', 'Automatique', 'Automatisch'),
    animHeld: ml('Still', 'Figée', 'Stillstehend'),
    animOnce: ml('Play once, then hold', 'Jouer une fois, puis garder la pose', 'Einmal abspielen, dann halten'),
    animTry: ml('Play on this machine', 'Lire sur cette machine', 'An dieser Maschine abspielen'),
    animStop: ml('Stop', 'Arrêter', 'Anhalten'),
    paramsKpi: ml('Parameters and KPI', 'Paramètres et KPI', 'Parameter und KPI'),
    editParams: ml('Edit the parameters…', 'Modifier les paramètres…', 'Parameter bearbeiten…'),
    editKpi: ml('Edit the KPI…', 'Modifier les KPI…', 'KPI bearbeiten…'),
    allSettings: ml('All settings…', 'Tous les réglages…', 'Alle Einstellungen…'),
    deleteSymbol: ml('Delete the symbol…', 'Supprimer le symbole…', 'Symbol löschen…'),
    atelierName: ml('Atelier name', "Nom de l'atelier", 'Name der Werkstatt'),
    building: ml('Building', 'Bâtiment', 'Gebäude'),
    opening: ml('Opening view', "Vue d'ouverture", 'Startansicht'),
    openingHint: ml(
      'How the atelier is framed when no default view is set.',
      "Le cadrage de l'atelier quand aucune vue par défaut n'est définie.",
      'Der Bildausschnitt, wenn keine Standardansicht festgelegt ist.'
    ),
    editOpening: ml('Choose the opening view…', "Choisir la vue d'ouverture…", 'Startansicht wählen…'),
    togglesHint: ml(
      'While you edit, the roof and zones buttons at the top set the atelier for everyone.',
      "Pendant l'édition, les boutons toiture et zones du haut règlent l'atelier pour tous.",
      'Während der Bearbeitung gelten die Schaltflächen Dach und Zonen oben für alle.'
    ),
    editMappings: ml('Edit the mappings…', 'Modifier les mappings…', 'Zuordnungen bearbeiten…'),
    floorMarks: ml('Floor marking', 'Marquage au sol', 'Bodenmarkierung'),
    floorMarksShown: ml('Machines marked', 'Machines marquées', 'Markierte Maschinen'),
    floorMarksFaults: ml('In fault', 'En défaut', 'Bei Störung'),
    floorMarksAbnormal: ml('Out of their normal state', 'Hors état normal', 'Außerhalb des Normalzustands'),
    floorMarksOff: ml('None', 'Aucune', 'Keine'),
    floorCurtain: ml('Curtain of light', 'Rideau lumineux', 'Lichtvorhang'),
    floorMarksHint: ml(
      "A striped band on the floor in the colour of the state, like a safety tape, and a curtain of light rising from it; a new one pulses a few seconds, a fault's breathes as long as it lasts. Not shown while you edit. A machine's normal state is set in its state mapping (none: producing).",
      "Une bande rayée au sol de la couleur de l'état, comme un ruban de sécurité, et un rideau de lumière qui en monte ; une nouvelle pulse quelques secondes, celle d'un défaut respire tant qu'il dure. Masquée pendant l'édition. L'état normal d'une machine se règle dans son mapping d'état (aucun : en production).",
      'Ein gestreiftes Band am Boden in der Farbe des Zustands, wie ein Absperrband, und ein Lichtvorhang darüber; ein neues pulsiert einige Sekunden, das einer Störung atmet, solange sie dauert. Beim Bearbeiten ausgeblendet. Der Normalzustand einer Maschine wird in ihrer Zustandszuordnung festgelegt (keiner: produzierend).'
    ),
    libraryEmpty: ml('Nothing imported yet.', 'Rien d’importé pour le moment.', 'Noch nichts importiert.'),
    openCatalog: ml('Open the catalog…', 'Ouvrir le catalogue…', 'Katalog öffnen…'),
    importExport: ml('Import and export', 'Importer et exporter', 'Importieren und exportieren'),
    deleteHint: ml(
      'A reason is asked before the atelier is deleted.',
      "Un motif est demandé avant la suppression de l'atelier.",
      'Vor dem Löschen der Werkstatt wird nach einem Grund gefragt.'
    ),
    deleteAtelier: ml("Delete the atelier…", "Supprimer l'atelier…", 'Werkstatt löschen…')
  },
  buildingDialog: {
    length: ml('Length (m)', 'Longueur (m)', 'Länge (m)'),
    width: ml('Width (m)', 'Largeur (m)', 'Breite (m)'),
    height: ml('Height (m)', 'Hauteur (m)', 'Höhe (m)'),
    bays: ml('Bays', 'Travées', 'Felder'),
    colStep: ml('Column step (m)', 'Pas poteaux (m)', 'Stützenraster (m)'),
    roofType: ml('Roof type', 'Type de toiture', 'Dachtyp'),
    floorType: ml('Floor type', 'Type de sol', 'Bodentyp'),
    navButtons: ml('Navigation buttons', 'Boutons de navigation', 'Navigationsschaltflächen'),
    roofShed: ml('Sheds (sawtooth)', 'Sheds (redents)', 'Sheddach'),
    roofFlat: ml('Flat', 'Plate', 'Flach'),
    roofMonoslope: ml('Monoslope', 'Monopente', 'Pultdach'),
    roofNone: ml('None', 'Aucune', 'Keine'),
    perimeterColumns: ml('Perimeter columns', 'Poteaux extérieurs', 'Außenstützen'),
    walls: ml('Transparent outer walls', 'Cloisons extérieures transparentes', 'Transparente Außenwände'),
    columnColor: ml('Column colour', 'Couleur des poteaux', 'Stützenfarbe'),
    colSteel: ml('Steel grey', 'Gris acier', 'Stahlgrau'),
    colWhite: ml('White (RAL 9010)', 'Blanc (RAL 9010)', 'Weiß (RAL 9010)'),
    colAnthracite: ml('Anthracite', 'Anthracite', 'Anthrazit'),
    colYellow: ml('Safety yellow', 'Jaune sécurité', 'Sicherheitsgelb'),
    colPetrol: ml('Petrol', 'Pétrole', 'Petrol'),
    sky: ml('Sky', 'Ciel', 'Himmel'),
    skyTheme: ml('Theme colours', 'Couleurs du thème', 'Farben des Themes'),
    skyDay: ml('Clear day', 'Plein jour', 'Klarer Tag'),
    skyOvercast: ml('Overcast', 'Couvert', 'Bedeckt'),
    skySunset: ml('Sunset', 'Coucher de soleil', 'Sonnenuntergang'),
    skyNight: ml('Night', 'Nuit', 'Nacht'),
    skyCustom: ml('Custom', 'Personnalisé', 'Benutzerdefiniert'),
    skyZenith: ml('Top colour', 'Couleur du haut', 'Farbe oben'),
    skyHorizon: ml('Horizon colour', 'Couleur de l’horizon', 'Farbe am Horizont')
  },
  configPanel: {
    deleteMachineHeading: ml('Delete the symbol', 'Supprimer le symbole', 'Symbol löschen'),
    machines: ml('Symbols', 'Symboles', 'Symbole'),
    searchMachine: ml(
      'Search for a symbol…',
      'Rechercher un symbole…',
      'Symbol suchen…'
    ),
    addMachine: ml('Add a symbol', 'Ajouter un symbole', 'Symbol hinzufügen'),
    edit: ml('Edit', 'Éditer', 'Bearbeiten'),
    viewOnly: ml('View', 'Visualiser', 'Anzeigen'),
    delete: ml('Delete', 'Supprimer', 'Löschen'),
    hidden: ml('Hidden in the scene', 'Masqué dans la scène', 'In der Szene ausgeblendet'),
    showAgain: ml('Hidden in the scene · show', 'Masqué dans la scène · afficher', 'In der Szene ausgeblendet · anzeigen'),
    noZone: ml('Outside the zones', 'Hors zone', 'Außerhalb der Zonen'),
    foldAll: ml('Fold every zone', 'Replier toutes les zones', 'Alle Zonen einklappen'),
    unfoldAll: ml('Unfold every zone', 'Déplier toutes les zones', 'Alle Zonen ausklappen'),
    frameZone: ml('Frame the zone', 'Cadrer la zone', 'Zone einpassen')
  },
  graphicsCatalog: {
    title: ml('Graphics catalog', 'Catalogue de graphiques', 'Grafikkatalog'),
    replaceFile: ml(
      'Replace the file (the symbols keep this resource)',
      'Remplacer le fichier (les symboles gardent cette ressource)',
      'Datei ersetzen (die Symbole behalten diese Ressource)'
    ),
    replaced: ml('File replaced', 'Fichier remplacé', 'Datei ersetzt'),
    replaceFailed: ml('The file could not be replaced.', "Le fichier n'a pas pu être remplacé.", 'Die Datei konnte nicht ersetzt werden.'),
    tabGlb: ml('3D objects (GLB)', 'Objets 3D (GLB)', '3D-Objekte (GLB)'),
    tabBillboards: ml('Billboards', 'Billboards', 'Billboards'),
    close: ml('Close', 'Fermer', 'Schließen'),
    import: ml('Import', 'Importer', 'Importieren'),
    name: ml('Name', 'Nom', 'Name'),
    resourceNamePlaceholder: ml(
      'Resource name',
      'Nom de la ressource',
      'Ressourcenname'
    ),
    library: ml('Library', 'Bibliothèque', 'Bibliothek'),
    optional: ml('(optional)', '(optionnel)', '(optional)'),
    chooseFile: ml('Choose a file', 'Choisir un fichier', 'Datei auswählen'),
    noResource: ml(
      'No resource imported',
      'Aucune ressource importée',
      'Keine Ressource importiert'
    ),
    noLibrary: ml('No library', 'Sans bibliothèque', 'Ohne Bibliothek'),
    delete: ml('Delete', 'Supprimer', 'Löschen'),
    fileUnreadable: ml(
      'Cannot read the file.',
      'Lecture du fichier impossible.',
      'Datei kann nicht gelesen werden.'
    ),
    importFailed: ml(
      'Import failed (write rights or backend unavailable).',
      "Échec de l'import (droits d'écriture ou backend indisponible).",
      'Import fehlgeschlagen (Schreibrechte oder Backend nicht verfügbar).'
    )
  },
  stateMapping: {
    title: ml("State mappings", "Mappings d'état", 'Zustandszuordnungen'),
    close: ml('Close', 'Fermer', 'Schließen'),
    cancel: ml('Cancel', 'Annuler', 'Abbrechen'),
    save: ml('Save', 'Enregistrer', 'Speichern'),
    mapping: ml('Mapping', 'Mapping', 'Zuordnung'),
    newItem: ml('New', 'Nouveau', 'Neu'),
    deleteMapping: ml(
      'Delete this mapping',
      'Supprimer ce mapping',
      'Diese Zuordnung löschen'
    ),
    name: ml('Name', 'Nom', 'Name'),
    fallbackState: ml('Default state', 'État par défaut', 'Standardzustand'),
    normalState: ml('Normal state', 'État normal', 'Normalzustand'),
    normalProducing: ml('Producing (every producing state)', 'En production (tout état de production)', 'Produzierend (jeder Produktionszustand)'),
    normalStateHint: ml(
      'Out of its normal state, a machine is marked on the floor (atelier Display tab, « Out of their normal state »).',
      "Hors de son état normal, une machine est marquée au sol (onglet Affichage de l'atelier, « Hors état normal »).",
      'Außerhalb ihres Normalzustands wird eine Maschine am Boden markiert (Registerkarte Anzeige der Werkstatt, „Außerhalb des Normalzustands“).'
    ),
    rulesHeading: ml(
      'Rules (first match wins)',
      'Règles (première correspondance gagne)',
      'Regeln (erste Übereinstimmung gewinnt)'
    ),
    addRule: ml('Add a rule', 'Ajouter une règle', 'Regel hinzufügen'),
    colorsHeading: ml('Colours per state', 'Couleurs par état', 'Farben pro Zustand'),
    min: ml('min', 'min', 'min'),
    max: ml('max', 'max', 'max'),
    newMappingName: ml('New mapping', 'Nouveau mapping', 'Neue Zuordnung'),
    statesHeading: ml('States', 'États', 'Zustände'),
    ownStates: ml(
      'States of this mapping (instead of the four built-in ones)',
      'États propres à ce mapping (au lieu des quatre états intégrés)',
      'Eigene Zustände dieser Zuordnung (statt der vier eingebauten)'
    ),
    stateKey: ml('Key', 'Clé', 'Schlüssel'),
    stateLabel: ml('Label', 'Libellé', 'Bezeichnung'),
    stateColor: ml('Colour', 'Couleur', 'Farbe'),
    stateRunning: ml('Production', 'Production', 'Produktion'),
    stateRunningHint: ml(
      'Counts as producing time (Gantt, stop analysis, TRS)',
      'Compte comme temps de production (Gantt, analyse des arrêts, TRS)',
      'Zählt als Produktionszeit (Gantt, Stillstandsanalyse, OEE)'
    ),
    stateFault: ml('Fault', 'Défaut', 'Störung'),
    stateFaultHint: ml(
      'Counted as a fault (not as a stop) in the atelier statistics',
      'Compté comme défaut (et non comme arrêt) dans les statistiques de l’atelier',
      'In der Werkstattstatistik als Störung (nicht als Stillstand) gezählt'
    ),
    stateOffOpening: ml('Off opening', 'Hors ouverture', 'Außerhalb der Öffnungszeit'),
    stateOffOpeningHint: ml(
      'Neither available nor a stop: removed from the opening time, like a non-worked period (TRS)',
      "Ni disponible ni arrêt : retiré du temps d'ouverture, comme une période non travaillée (TRS)",
      'Weder verfügbar noch Stillstand: aus der Öffnungszeit herausgenommen, wie eine arbeitsfreie Zeit (OEE)'
    ),
    addState: ml('Add a state', 'Ajouter un état', 'Zustand hinzufügen'),
    deleteState: ml('Delete this state', 'Supprimer cet état', 'Diesen Zustand löschen'),
    inputsHeading: ml('Inputs', 'Entrées', 'Eingänge'),
    inputsHint: ml(
      'Each symbol binds a datapoint to every input. The main input is its state datapoint; min / max of a rule apply to it, as a code rounded to the nearest integer.',
      'Chaque symbole lie un datapoint à chaque entrée. L’entrée principale est son datapoint d’état ; le min / max d’une règle s’y applique, en code arrondi à l’entier.',
      'Jedes Symbol bindet an jeden Eingang einen Datenpunkt. Der Haupteingang ist sein Zustands-Datenpunkt; Min / Max einer Regel gelten für ihn, auf eine ganze Zahl gerundet.'
    ),
    mainInput: ml('State datapoint (main input)', 'Datapoint d’état (entrée principale)', 'Zustands-Datenpunkt (Haupteingang)'),
    declaredInput: ml('State declared by an operator', 'État déclaré par l’opérateur', 'Vom Bediener gemeldeter Zustand'),
    inputKey: ml('Key', 'Clé', 'Schlüssel'),
    inputLabel: ml('Label', 'Libellé', 'Bezeichnung'),
    addInput: ml('Add an input', 'Ajouter une entrée', 'Eingang hinzufügen'),
    newInputLabel: ml('Input', 'Entrée', 'Eingang'),
    deleteInput: ml('Delete this input and the conditions on it', 'Supprimer cette entrée et les conditions qui la testent', 'Diesen Eingang und seine Bedingungen löschen'),
    inputKeyInvalid: ml(
      'A key: a letter, then letters, digits or _ ; unique, not "state".',
      'Une clé : une lettre, puis lettres, chiffres ou _ ; unique, pas « state ».',
      'Ein Schlüssel: ein Buchstabe, dann Buchstaben, Ziffern oder _; eindeutig, nicht „state“.'
    ),
    causeState: ml('By the cause', 'Selon la cause', 'Nach der Ursache'),
    causeStatesHeading: ml('States by the cause', 'États selon la cause', 'Zustände nach der Ursache'),
    causeStatesHint: ml(
      'A rule "By the cause" gives one of these states, by the class of the stop cause in progress (its catalogue): planned, or any other (unplanned, unknown, none).',
      'Une règle « Selon la cause » donne l’un de ces états, d’après la classe de la cause d’arrêt en cours (son référentiel) : planifiée, ou toute autre (non planifiée, inconnue, aucune).',
      'Eine Regel „Nach der Ursache“ ergibt einen dieser Zustände, je nach Klasse der laufenden Stillstandsursache: geplant oder jede andere.'
    ),
    causePlanned: ml('Planned cause', 'Cause planifiée', 'Geplante Ursache'),
    causeUnplanned: ml('Other cause or none', 'Autre cause ou aucune', 'Andere oder keine Ursache'),
    boundsHint: ml('empty: no bound', 'vide : sans borne', 'leer: keine Grenze'),
    addCondition: ml('Add a condition', 'Ajouter une condition', 'Bedingung hinzufügen'),
    conditionInput: ml('Input', 'Entrée', 'Eingang'),
    opEq: ml('=', '=', '='),
    opNe: ml('≠', '≠', '≠'),
    opIn: ml('between', 'entre', 'zwischen'),
    opOut: ml('outside', 'hors de', 'außerhalb'),
    conditionValue: ml('Value (number, text, true / false)', 'Valeur (nombre, texte, vrai / faux)', 'Wert (Zahl, Text, wahr / falsch)'),
    deleteCondition: ml('Delete this condition', 'Supprimer cette condition', 'Diese Bedingung löschen'),
    moveUp: ml('Move up', 'Monter', 'Nach oben'),
    moveDown: ml('Move down', 'Descendre', 'Nach unten'),
    deleteRule: ml('Delete this rule', 'Supprimer cette règle', 'Diese Regel löschen'),
    ruleAll: ml('and', 'et', 'und')
  },
  trsThresholds: {
    title: ml('TRS thresholds', 'Seuils TRS', 'OEE-Schwellenwerte'),
    close: ml('Close', 'Fermer', 'Schließen'),
    cancel: ml('Cancel', 'Annuler', 'Abbrechen'),
    save: ml('Save', 'Enregistrer', 'Speichern'),
    configuration: ml('Configuration', 'Configuration', 'Konfiguration'),
    newItem: ml('New', 'Nouveau', 'Neu'),
    deleteConfig: ml(
      'Delete this configuration',
      'Supprimer cette configuration',
      'Diese Konfiguration löschen'
    ),
    name: ml('Name', 'Nom', 'Name'),
    bandsHeading: ml(
      'Value bands (TRS ≥ threshold → colour)',
      'Bandes de valeurs (TRS ≥ seuil → couleur)',
      'Wertebänder (OEE ≥ Schwelle → Farbe)'
    ),
    colThreshold: ml('Threshold (%)', 'Seuil (%)', 'Schwelle (%)'),
    colColour: ml('Colour', 'Couleur', 'Farbe'),
    colLabel: ml('Label', 'Libellé', 'Bezeichnung'),
    addBand: ml('Add a band', 'Ajouter une bande', 'Band hinzufügen'),
    newConfigName: ml('New thresholds', 'Nouveaux seuils', 'Neue Schwellenwerte')
  }
} as const;

/** The label of a symbol's representation (MachineType); an unknown one as it is stored. */
export function machineTypeLabel(type: string): string {
  const label = machineTypeText(type);
  return label ? localize(label) : type;
}

/** "from <start> to <end>" range label for the machine dashboard period. */
export function rangeLabelMsg(start: string, end: string): string {
  return localize(
    ml(`from ${start} to ${end}`, `du ${start} au ${end}`, `von ${start} bis ${end}`)
  );
}

/** "Link <n>" fallback label for an unnamed external dashboard link. */
export function linkFallbackMsg(n: number): string {
  return localize(ml(`Link ${n}`, `Lien ${n}`, `Link ${n}`));
}

/** Hint describing the max number of external dashboard links shown in the popup. */
export function dashboardLinksHintMsg(max: number): string {
  return localize(
    ml(
      `Up to ${max} links appear as buttons in the machine card (popup). Each link opens in a new tab.`,
      `Jusqu'à ${max} liens s'affichent comme boutons dans la fiche machine (popup). Chaque lien s'ouvre dans un nouvel onglet.`,
      `Bis zu ${max} Links erscheinen als Schaltflächen in der Maschinenkarte (Popup). Jeder Link öffnet sich in einem neuen Tab.`
    )
  );
}

/** "No <class> stop over the period." message for the machine-dashboard Pareto. */
export function noStopOfClassMsg(klass: string): string {
  return localize(
    ml(
      `No ${klass} stop over the period.`,
      `Aucun arrêt ${klass} sur la période.`,
      `Kein Stillstand (${klass}) im Zeitraum.`
    )
  );
}

/** Confirm-delete message for a machine in the config panel (plain string). */
export function confirmDeleteMachineMsg(name: string): string {
  return localize(
    ml(
      `Remove the symbol « ${name} » from this atelier?`,
      `Supprimer le symbole « ${name} » de cet atelier ?`,
      `Symbol « ${name} » aus dieser Werkstatt entfernen?`
    )
  );
}

/** "Machines (<shown>/<total>)" section title for the config panel. */
export function machinesCountMsg(shown: number, total: number): string {
  return localize(
    ml(
      `Symbols (${shown}/${total})`,
      `Symboles (${shown}/${total})`,
      `Symbole (${shown}/${total})`
    )
  );
}

/** "Resources (<n>)" subhead for the graphics catalog. */
export function resourcesCountMsg(n: number): string {
  return localize(ml(`Resources (${n})`, `Ressources (${n})`, `Ressourcen (${n})`));
}

/** "File too large" error for the graphics-catalog import (plain string). */
export function fileTooLargeMsg(sizeMb: string, maxMb: number): string {
  return localize(
    ml(
      `File too large (${sizeMb} MB, max ${maxMb} MB).`,
      `Fichier trop volumineux (${sizeMb} Mo, max ${maxMb} Mo).`,
      `Datei zu groß (${sizeMb} MB, max ${maxMb} MB).`
    )
  );
}

/** Confirm-delete message for an atelier (plain string with the atelier name). */
export function confirmDeleteAtelierMsg(name: string): string {
  return localize(
    ml(
      `Permanently delete the atelier « ${name} » and its datapoint?`,
      `Supprimer définitivement l'atelier « ${name} » et son datapoint ?`,
      `Werkstatt « ${name} » und ihren Datapoint endgültig löschen?`
    )
  );
}

/** The site's machines could not be read (winccoa-fra-msp-stma#381). */
export function siteErrorMsg(text: string): string {
  return localize(ml(`Site machines unavailable: ${text}.`, `Machines du site indisponibles : ${text}.`, `Maschinen des Standorts nicht verfügbar: ${text}.`));
}

/**
 * Button updating from the site every symbol of the atelier that is a site machine — bindings from the site, position,
 * and atelier settings kept: the re-export of an atelier after the update to 2.2.1 (winccoa-fra-msp-stma#373).
 */
export function siteUpdateAllMsg(n: number): string {
  return localize(ml(
    `Update the ${n} site machine${n > 1 ? 's' : ''} of this atelier`,
    `Mettre à jour ${n > 1 ? `les ${n} machines` : 'la machine'} du site de cet atelier`,
    `${n} Standortmaschine${n > 1 ? 'n' : ''} dieser Werkstatt aktualisieren`
  ));
}

/** Button adding every machine of a workcenter not yet in the atelier (winccoa-fra-msp-stma#381). */
export function siteAddAllMsg(n: number): string {
  return localize(ml(`Add all (${n})`, `Tout ajouter (${n})`, `Alle hinzufügen (${n})`));
}

/** What an import text holds, before it is added (winccoa-fra-msp-stma#338). */
export function importSummaryMsg(symbols: number, conflicts: number, mappings: number, source: string): string {
  const fr = `${symbols} symbole${symbols > 1 ? 's' : ''}${source ? ` (${source})` : ''}`
    + `${conflicts ? `, dont ${conflicts} déjà dans cet atelier` : ''}`
    + `${mappings ? ` ; ${mappings} mapping${mappings > 1 ? 's' : ''} d’états` : ''}.`;
  const en = `${symbols} symbol${symbols > 1 ? 's' : ''}${source ? ` (${source})` : ''}`
    + `${conflicts ? `, ${conflicts} already in this atelier` : ''}`
    + `${mappings ? `; ${mappings} state mapping${mappings > 1 ? 's' : ''}` : ''}.`;
  const de = `${symbols} Symbol${symbols > 1 ? 'e' : ''}${source ? ` (${source})` : ''}`
    + `${conflicts ? `, davon ${conflicts} bereits in dieser Werkstatt` : ''}`
    + `${mappings ? `; ${mappings} Zustandszuordnung${mappings > 1 ? 'en' : ''}` : ''}.`;
  return localize(ml(en, fr, de));
}

/** Why an import text is refused (symbol-import.ts `ImportError`). */
export function importErrorMsg(e: { reason: string; detail?: string; index?: number; value?: string }): string {
  const n = e.index ?? 0;
  const v = e.value ?? '';
  switch (e.reason) {
    case 'empty':
      return localize(ml('Paste the JSON of one or several symbols, or choose a file.', 'Collez le JSON d’un ou de plusieurs symboles, ou choisissez un fichier.', 'Fügen Sie das JSON eines oder mehrerer Symbole ein oder wählen Sie eine Datei.'));
    case 'json':
      return localize(ml(`Invalid JSON: ${e.detail ?? ''}`, `JSON invalide : ${e.detail ?? ''}`, `Ungültiges JSON: ${e.detail ?? ''}`));
    case 'format':
      return localize(ml(`Not a Machine Fleet symbol file (${e.detail ?? ''}).`, `Ce n’est pas un fichier de symboles Machine Fleet (${e.detail ?? ''}).`, `Keine Machine-Fleet-Symboldatei (${e.detail ?? ''}).`));
    case 'version':
      return localize(ml(`File version ${e.detail ?? ''} not supported (1 at most).`, `Version ${e.detail ?? ''} du fichier non prise en charge (1 au plus).`, `Dateiversion ${e.detail ?? ''} nicht unterstützt (höchstens 1).`));
    case 'noSymbol':
      return localize(ml('No symbol in this text.', 'Aucun symbole dans ce texte.', 'Kein Symbol in diesem Text.'));
    default:
      break;
  }
  if (e.detail === 'notObject') return localize(ml(`Symbol ${n}: not an object.`, `Symbole n° ${n} : ce n’est pas un objet.`, `Symbol ${n}: kein Objekt.`));
  if (e.detail === 'name') return localize(ml(`Symbol ${n}: no name.`, `Symbole n° ${n} : nom manquant.`, `Symbol ${n}: kein Name.`));
  if (e.detail === 'type') return localize(ml(`Symbol ${n}: unknown representation "${v}".`, `Symbole n° ${n} : représentation « ${v} » inconnue.`, `Symbol ${n}: unbekannte Darstellung „${v}“.`));
  return localize(ml(`Symbol ${n}: id "${v}" twice in the text.`, `Symbole n° ${n} : identifiant « ${v} » en double dans le texte.`, `Symbol ${n}: Kennung „${v}“ doppelt im Text.`));
}

/** Replace a symbol already in the atelier? (winccoa-fra-msp-stma#338). */
export function replaceSymbolMsg(name: string): string {
  return localize(ml(`"${name}" already exists in this atelier. Replace it?`, `« ${name} » existe déjà dans cet atelier. Le remplacer ?`, `„${name}“ existiert bereits in dieser Werkstatt. Ersetzen?`));
}

/** The 3D model uploaded in the wizard, and its failure. */
export function uploadGlbMsg(state: 'idle' | 'busy' | 'failed'): string {
  if (state === 'busy') return localize(ml('Uploading…', 'Téléversement…', 'Hochladen…'));
  if (state === 'failed') return localize(ml('Upload failed.', 'Le téléversement a échoué.', 'Hochladen fehlgeschlagen.'));
  return localize(ml('Upload a GLB…', 'Téléverser un GLB…', 'GLB hochladen…'));
}

/** Confirmation of a declared state (winccoa-fra-msp-stma#339): the machine, the state before and after. */
export function declareStateMsg(machine: string, before: string, after: string): string {
  return localize(ml(`${machine}: declared state ${before} → ${after}.`, `${machine} : état déclaré ${before} → ${after}.`, `${machine}: gemeldeter Zustand ${before} → ${after}.`));
}

/** Time of day of an ISO date, as the viewer reads it ('' when unreadable). */
function timeOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Someone else edits the atelier (winccoa-fra-msp-stma#402): who, since when. */
export function lockHolderMsg(user: string, since: string): string {
  const t = timeOf(since);
  return localize(ml(
    `${user || 'Someone'} is editing this atelier${t ? ` since ${t}` : ''}: edit mode is theirs until they leave it.`,
    `${user || 'Quelqu’un'} modifie cet atelier${t ? ` depuis le ${t}` : ''} : le mode édition lui est réservé jusqu’à ce qu’il en sorte.`,
    `${user || 'Jemand'} bearbeitet diese Werkstatt${t ? ` seit ${t}` : ''}: Der Bearbeitungsmodus bleibt dieser Person vorbehalten, bis sie ihn verlässt.`
  ));
}

/** The atelier was saved by someone else since this view opened it (#402). */
export function remoteSaveMsg(by: string, at: string): string {
  const t = timeOf(at);
  return localize(ml(
    `This atelier was changed by ${by || 'someone else'}${t ? ` (${t})` : ''}. Reload it to see the changes; until then, nothing you change in it is saved.`,
    `Cet atelier a été modifié par ${by || 'quelqu’un d’autre'}${t ? ` (le ${t})` : ''}. Rechargez-le pour voir ses modifications ; d’ici là, rien de ce que vous y changez n’est enregistré.`,
    `Diese Werkstatt wurde von ${by || 'jemand anderem'}${t ? ` (${t})` : ''} geändert. Laden Sie sie neu, um die Änderungen zu sehen; bis dahin wird nichts gespeichert, was Sie ändern.`
  ));
}

/** This view lost the atelier's edit lock (#402): edit mode left. */
export function lockLostMsg(user: string): string {
  return localize(ml(
    `${user ? `${user} now edits this atelier` : 'The edit lock of this atelier was lost'}: edit mode left. What you changed until now is saved.`,
    `${user ? `${user} modifie maintenant cet atelier` : 'Le verrou de modification de cet atelier a été perdu'} : mode édition quitté. Ce que vous aviez modifié jusque-là est enregistré.`,
    `${user ? `${user} bearbeitet jetzt diese Werkstatt` : 'Die Bearbeitungssperre dieser Werkstatt ging verloren'}: Bearbeitungsmodus verlassen. Ihre bisherigen Änderungen sind gespeichert.`
  ));
}

/** A change not saved, as someone else edits the atelier (#402). */
export function notSavedMsg(user: string): string {
  return localize(ml(
    `Not saved: ${user || 'someone else'} is editing this atelier.`,
    `Non enregistré : ${user || 'quelqu’un d’autre'} modifie cet atelier.`,
    `Nicht gespeichert: ${user || 'jemand anderes'} bearbeitet diese Werkstatt.`
  ));
}

/** The view's reload button (#402). */
export const reloadAtelierLabel = ml('Reload', 'Recharger', 'Neu laden');


/** Confirm-delete message for a saved view (plain string). */
export function confirmDeleteViewMsg(name: string, everyone: boolean): string {
  return localize(
    everyone
      ? ml(`Delete the view « ${name} » for everyone?`, `Supprimer la vue « ${name} » pour tous ?`, `Ansicht « ${name} » für alle löschen?`)
      : ml(`Delete the view « ${name} »?`, `Supprimer la vue « ${name} » ?`, `Ansicht « ${name} » löschen?`)
  );
}

/** « 3 machines », « 1 machine ». */
export function machineCountMsg(n: number): string {
  const s = n > 1 ? 's' : '';
  return localize(ml(`${n} machine${n === 1 ? '' : 's'}`, `${n} machine${s}`, `${n} Maschine${n === 1 ? '' : 'n'}`));
}

/** A mapping in the selector of the state mappings dialog: « MES — 53 machines », « Standard — no machine ». */
export function mappingItemLabel(name: string, n: number): string {
  if (n > 0) return `${name} — ${machineCountMsg(n)}`;
  return `${name} — ${localize(ml('no machine', 'aucune machine', 'keine Maschine'))}`;
}

/** The machines whose rectangles overlap, counted in the layout panel. */
export function overlapMsg(n: number): string {
  return localize(ml(`${n} symbols overlap.`, `${n} symboles se chevauchent.`, `${n} Symbole überlappen sich.`));
}

/** « Position from the corner of the zone « Usinage » ». */
export function fromZoneMsg(zone: string): string {
  return localize(ml(
    `From the corner of the zone « ${zone} ».`,
    `Depuis le coin de la zone « ${zone} ».`,
    `Von der Ecke der Zone « ${zone} » aus.`
  ));
}

/** Confirm-delete message for several symbols (plain string). */
export function confirmDeleteSymbolsMsg(n: number): string {
  return localize(ml(`Delete these ${n} symbols?`, `Supprimer ces ${n} symboles ?`, `Diese ${n} Symbole löschen?`));
}
