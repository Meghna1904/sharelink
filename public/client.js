/* ══════════════════════════════════════════════════════════════════════
   ShareLink — frontend  v2
   Quiet editorial feed: timeline by day, partner initial badges,
   skeleton loading, staggered entrance, refined state management.
══════════════════════════════════════════════════════════════════════ */

/* ── Session state ────────────────────────────────────────────────────── */
const session = { name: "", code: "", links: [], people: [], ownerName: null, collections: [] };
let matchedPerson = null;
let activePersonAction = null;
let activeFilter = "all";
let activeTag = null;
let activeCollection = null;
let shelfView = localStorage.getItem("sl.view") === "list" ? "list" : "grid";
let groupByDate = localStorage.getItem("sl.groupDates") !== "false";
let metadataPreviewTimer = 0;
let metadataPreviewRevision = 0;
let autoFetchedTitle = "";
const favoriteSaveQueues = new Map();
const favoriteRevisions = new Map();
const persistedFavorites = new Map();
const favoriteRemovalTimers = new Map();
let toastTimer = 0;
let activeFavoriteToast = null;
let activeMoveLinkId = null;
let activePreviewId = null;
let previewOpener = null;
let returnToPreviewId = null;
const metadataLoads = new Map();

/* ── DOM refs ─────────────────────────────────────────────────────────── */
const $ = (id) => document.getElementById(id);

const el = {
  loginView:        $("loginView"),
  appView:          $("appView"),
  loginForm:        $("loginForm"),
  loginError:       $("loginError"),
  loginSubmitBtn:   $("loginSubmitBtn"),
  coupleCode:       $("coupleCode"),
  identityPicker:   $("identityPicker"),
  peopleList:       $("peopleList"),
  rememberIdentity: $("rememberIdentity"),
  newPersonButton:  $("newPersonButton"),
  newPersonPanel:   $("newPersonPanel"),
  newPersonForm:    $("newPersonForm"),
  newPersonName:    $("newPersonName"),
  newPersonError:   $("newPersonError"),
  similarPersonPrompt: $("similarPersonPrompt"),
  similarPersonMessage: $("similarPersonMessage"),
  useSimilarPersonButton: $("useSimilarPersonButton"),
  confirmNewPersonButton: $("confirmNewPersonButton"),
  backToPinButton:  $("backToPinButton"),
  backToPeopleButton: $("backToPeopleButton"),
  userMenuButton:   $("userMenuButton"),
  userDropdown:     $("userDropdown"),
  switchUserButton: $("switchUserButton"),
  signOutButton:    $("signOutButton"),
  settingsButton:   $("settingsButton"),
  settingsDialog:   $("settingsDialog"),
  collectionsDialog: $("collectionsDialog"),
  collectionsList: $("collectionsList"),
  collectionForm: $("collectionForm"),
  collectionNameInput: $("collectionNameInput"),
  collectionError: $("collectionError"),
  moveCollectionDialog: $("moveCollectionDialog"),
  moveCollectionForm: $("moveCollectionForm"),
  moveCollectionSelect: $("moveCollectionSelect"),
  moveCollectionError: $("moveCollectionError"),
  linkCollection: $("linkCollection"),
  gridViewButton: $("gridViewButton"),
  listViewButton: $("listViewButton"),
  groupByDate: $("groupByDate"),
  mobileGroupByDate: $("mobileGroupByDate"),
  manageCollectionsButton: $("manageCollectionsButton"),
  filtersButton: $("filtersButton"),
  filtersDialog: $("filtersDialog"),
  filtersCloseButton: $("filtersCloseButton"),
  secondaryFilterChips: $("secondaryFilterChips"),
  collectionChips: $("collectionChips"),
  collectionsMenu: $("collectionsMenu"),
  settingsCloseButton: $("settingsCloseButton"),
  settingsCancelButton: $("settingsCancelButton"),
  mergePeopleList:  $("mergePeopleList"),
  renamePersonDialog: $("renamePersonDialog"),
  renamePersonForm: $("renamePersonForm"),
  renamePersonInput: $("renamePersonInput"),
  renamePersonError: $("renamePersonError"),
  mergePersonDialog: $("mergePersonDialog"),
  mergePersonMessage: $("mergePersonMessage"),
  mergeTargetName: $("mergeTargetName"),
  mergePersonError: $("mergePersonError"),
  confirmPersonMerge: $("confirmPersonMerge"),
  removePersonDialog: $("removePersonDialog"),
  keepLinkCount: $("keepLinkCount"),
  deleteLinkCount: $("deleteLinkCount"),
  confirmPersonNameField: $("confirmPersonNameField"),
  confirmPersonNameLabel: $("confirmPersonNameLabel"),
  confirmPersonNameInput: $("confirmPersonNameInput"),
  removePersonError: $("removePersonError"),
  confirmPersonRemove: $("confirmPersonRemove"),
  userAvatar:       $("userAvatar"),
  headerSearch:     $("headerSearch"),
  mobileSearchToggle: $("mobileSearchToggle"),
  spaceLabel:       $("spaceLabel"),
  linkForm:         $("linkForm"),
  editingId:        $("editingId"),
  urlInput:         $("urlInput"),
  titleInput:       $("titleInput"),
  noteInput:        $("noteInput"),
  tagsInput:        $("tagsInput"),
  linkError:        $("linkError"),
  saveButton:       $("saveButton"),
  saveBtnLabel:     $("saveBtnLabel"),
  cancelEditButton: $("cancelEditButton"),
  composerExtra:    $("composerExtra"),
  extrasToggle:     $("extrasToggle"),
  composerPreview:  $("composerPreview"),
  composerFavicon:  $("composerFavicon"),
  composerFaviconLetter: $("composerFaviconLetter"),
  composerDomain:   $("composerDomain"),
  composerPreviewLoading: $("composerPreviewLoading"),
  tagEntryInput:    $("tagEntryInput"),
  tagChipList:      $("tagChipList"),
  tagSuggestions:   $("tagSuggestions"),
  emptyState:       $("emptyState"),
  linkFeed:         $("linkFeed"),
  skeletonFeed:     $("skeletonFeed"),
  listStatus:       $("listStatus"),
  searchInput:      $("searchInput"),
  filterChips:      $("filterChips"),
  noResults:        $("noResults"),
  clearFiltersButton: $("clearFiltersButton"),
  confirmDialog:    $("confirmDialog"),
  confirmHeading:   $("confirmHeading"),
  confirmMsg:       $("confirmMsg"),
  toast:            $("toast"),
  toastMessage:     $("toastMessage"),
  toastSeparator:   $("toastSeparator"),
  toastUndo:        $("toastUndo"),
  previewBackdrop:  $("previewBackdrop"),
  previewPanel:     $("previewPanel"),
  previewClose:     $("previewClose"),
  previewTitle:     $("previewTitle"),
  previewMeta:      $("previewMeta"),
  previewDescription: $("previewDescription"),
  previewNote:      $("previewNote"),
  previewTags:      $("previewTags"),
  previewImage:     $("previewImage"),
  previewImageFallback: $("previewImageFallback"),
  previewFavicon:   $("previewFavicon"),
  previewFallbackGlyph: $("previewFallbackGlyph"),
  previewFallbackDomain: $("previewFallbackDomain"),
  previewSkeleton:  $("previewSkeleton"),
  previewLoadingLines: $("previewLoadingLines"),
  previewOpenSite:  $("previewOpenSite"),
  previewFavorite:  $("previewFavorite"),
  tplDayGroup:      $("tplDayGroup"),
  tplLink:          $("linkTemplate"),
  tplSkeleton:      $("tplSkeleton"),
};

/* ── Boot ─────────────────────────────────────────────────────────────── */
restoreSession();
wireEvents();

function wireEvents() {
  el.loginForm.addEventListener("submit", onLogin);
  el.peopleList.addEventListener("click", onPickPersonClick);
  el.newPersonButton.addEventListener("click", showNewPersonPanel);
  el.newPersonForm.addEventListener("submit", onCreatePerson);
  el.useSimilarPersonButton.addEventListener("click", () => matchedPerson && enterAsPerson(matchedPerson.name));
  el.confirmNewPersonButton.addEventListener("click", () => createNewPerson(true));
  el.backToPinButton.addEventListener("click", backToPin);
  el.backToPeopleButton.addEventListener("click", backToPeople);
  el.userMenuButton.addEventListener("click", () => {
    const open = el.userDropdown.classList.contains("hidden");
    closeUserMenu();
    if (open) {
      el.userDropdown.classList.remove("hidden");
      el.userMenuButton.setAttribute("aria-expanded", "true");
    }
  });
  el.switchUserButton.addEventListener("click", onSwitchUser);
  el.signOutButton.addEventListener("click", onLogout);
  el.settingsButton.addEventListener("click", openPeopleSettings);
  el.manageCollectionsButton.addEventListener("click", () => {
    el.collectionsMenu.open = false;
    openCollections();
  });
  el.collectionForm.addEventListener("submit", onCreateCollection);
  el.collectionsList.addEventListener("click", onCollectionAction);
  el.moveCollectionForm.addEventListener("submit", onMoveCollection);
  el.gridViewButton.addEventListener("click", () => setShelfView("grid"));
  el.listViewButton.addEventListener("click", () => setShelfView("list"));
  el.groupByDate.checked = groupByDate;
  el.mobileGroupByDate.checked = groupByDate;
  setShelfView(shelfView, false);
  const onGroupByDateChange = (event) => {
    groupByDate = event.currentTarget.checked;
    el.groupByDate.checked = groupByDate;
    el.mobileGroupByDate.checked = groupByDate;
    localStorage.setItem("sl.groupDates", String(groupByDate));
    renderFeed();
  };
  el.groupByDate.addEventListener("change", onGroupByDateChange);
  el.mobileGroupByDate.addEventListener("change", onGroupByDateChange);
  el.settingsCloseButton.addEventListener("click", () => el.settingsDialog.close());
  el.settingsCancelButton.addEventListener("click", () => el.settingsDialog.close());
  el.mergePeopleList.addEventListener("click", onPersonSettingsClick);
  el.renamePersonForm.addEventListener("submit", onRenamePerson);
  el.confirmPersonMerge.addEventListener("click", onMergePerson);
  el.confirmPersonRemove.addEventListener("click", onRemovePerson);
  el.confirmPersonNameInput.addEventListener("input", updateRemoveConfirmation);
  document.querySelectorAll('[name="removeLinksChoice"]').forEach((radio) => radio.addEventListener("change", updateRemoveConfirmation));
  document.querySelectorAll("[data-close-dialog]").forEach((button) => button.addEventListener("click", () => $(button.dataset.closeDialog).close()));
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".person-actions")) closePersonMenus();
  });
  el.mobileSearchToggle.addEventListener("click", toggleMobileSearch);
  el.filtersButton.addEventListener("click", () => {
    el.filtersDialog.showModal();
    el.filtersButton.setAttribute("aria-expanded", "true");
  });
  el.filtersCloseButton.addEventListener("click", () => el.filtersDialog.close());
  el.filtersDialog.addEventListener("close", () => el.filtersButton.setAttribute("aria-expanded", "false"));
  el.linkForm.addEventListener("submit", onSaveLink);
  el.cancelEditButton.addEventListener("click", () => {
    returnToPreviewId = null;
    resetComposer();
  });
  el.toastUndo.addEventListener("click", undoFavoriteChange);

  // Reveal expanded fields when URL input is focused
  el.urlInput.addEventListener("focus", expandComposer);
  el.urlInput.addEventListener("input", onComposerUrlInput);
  el.extrasToggle.addEventListener("click", () => {
    if (el.composerExtra.classList.contains("hidden")) expandComposer();
    else collapseComposer();
  });
  el.tagEntryInput.addEventListener("keydown", onTagEntryKeydown);
  el.tagEntryInput.addEventListener("input", renderTagSuggestions);
  el.tagEntryInput.addEventListener("focus", renderTagSuggestions);
  el.tagChipList.addEventListener("click", onTagChipClick);
  el.tagSuggestions.addEventListener("click", onTagSuggestionClick);

  // Delegate edit / delete clicks on the feed
  el.linkFeed.addEventListener("click", onFeedClick);
  el.linkFeed.addEventListener("auxclick", onFeedAuxClick);
  el.linkFeed.addEventListener("keydown", onFeedKeydown);
  el.clearFiltersButton.addEventListener("click", clearFilters);
  el.previewClose.addEventListener("click", () => closePreview());
  el.previewBackdrop.addEventListener("click", (event) => {
    if (event.target === el.previewBackdrop) closePreview();
  });
  el.previewPanel.addEventListener("click", onPreviewPanelClick);
  for (const filterGroup of [el.filterChips, el.secondaryFilterChips, el.collectionChips]) {
    filterGroup.addEventListener("click", (event) => {
      const tagChip = event.target.closest("[data-tag-filter]");
      if (tagChip) {
        hideToast();
        activeTag = activeTag === tagChip.dataset.tagFilter ? null : tagChip.dataset.tagFilter;
        activeFilter = "all";
        renderFeed();
        return;
      }
      const chip = event.target.closest("[data-filter]");
      if (!chip) return;
      hideToast();
      activeFilter = chip.dataset.filter;
      activeCollection = null;
      activeTag = null;
      if (chip.dataset.filter.startsWith("collection:")) el.collectionsMenu.open = false;
      renderFeed();
    });
  }
  el.searchInput.addEventListener("input", () => {
    hideToast();
    renderFeed();
  });
  document.addEventListener("keydown", onGlobalKeydown);
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".link-menu-wrap")) closeLinkMenus();
    if (!event.target.closest(".user-menu-wrap")) closeUserMenu();
    if (!event.target.closest(".person-actions")) closePersonMenus();
    if (!event.target.closest(".collections-menu")) el.collectionsMenu.open = false;
    if (window.matchMedia("(max-width: 599px)").matches && !event.target.closest(".header-search")) {
      closeMobileSearch();
    }
  });
}

/* ══════════════════════════════════════════════════════════════════════
   LOGIN / LOGOUT
══════════════════════════════════════════════════════════════════════ */
async function onLogin(e) {
  e.preventDefault();
  clearError(el.loginError);

  const code = el.coupleCode.value.trim();

  if (!code) { showError(el.loginError, "Enter the shared code."); el.coupleCode.focus(); return; }
  setInputInvalid(el.coupleCode, false);

  await withBusy(el.loginSubmitBtn, async () => {
    const data = await api("/api/session", {
      method: "POST",
      body: { code },
      includeAuth: false,
    });
    session.code = code;
    session.people = data.people;
    session.ownerName = data.ownerName ?? null;
    const remembered = readSavedIdentity();
    const rememberedPerson = remembered?.code === code
      ? data.people.find((person) => person.name === remembered.name)
      : null;
    if (rememberedPerson) {
      await enterAsPerson(rememberedPerson.name, { remember: true });
    } else {
      showPeoplePicker(data.people, data.ownerName);
    }
  }, el.loginError);
}

function showPeoplePicker(people, ownerName = null) {
  session.people = people;
  session.ownerName = ownerName;
  el.loginForm.classList.add("hidden");
  el.identityPicker.classList.remove("hidden");
  el.newPersonPanel.classList.add("hidden");
  el.peopleList.textContent = "";
  if (!people.length) {
    const empty = document.createElement("p");
    empty.className = "people-empty";
    empty.textContent = "No one has picked a name yet.";
    el.peopleList.append(empty);
  }
  for (const person of people) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "person-choice";
    button.dataset.personName = person.name;
    const avatar = document.createElement("span");
    avatar.className = "person-choice-avatar";
    avatar.textContent = person.name.trim().charAt(0).toLocaleUpperCase() || "?";
    const name = document.createElement("span");
    name.className = "person-choice-name";
    name.textContent = person.name;
    const count = document.createElement("span");
    count.className = "person-choice-count";
    count.textContent = `${person.linkCount} ${person.linkCount === 1 ? "link" : "links"}`;
    button.append(avatar, name, count);
    el.peopleList.append(button);
  }
  requestAnimationFrame(() => {
    (el.peopleList.querySelector(".person-choice") ?? el.newPersonButton).focus();
  });
}

function onPickPersonClick(event) {
  const button = event.target.closest("[data-person-name]");
  if (button) enterAsPerson(button.dataset.personName);
}

async function enterAsPerson(name, { remember = el.rememberIdentity.checked } = {}) {
  session.name = name;
  saveIdentity({ name, code: session.code }, remember);
  el.loginView.classList.add("hidden");
  el.appView.classList.remove("hidden");
  showApp();
  showSkeleton();
  await loadLinks().catch(() => {
    clearStoredIdentity();
    session.name = "";
    el.appView.classList.add("hidden");
    el.loginView.classList.remove("hidden");
    el.identityPicker.classList.add("hidden");
    el.loginForm.classList.remove("hidden");
    hideSkeleton();
    showError(el.loginError, "Couldn’t open the shelf. Check the PIN and try again.");
  });
}

function showNewPersonPanel() {
  matchedPerson = null;
  el.identityPicker.classList.add("hidden");
  el.newPersonPanel.classList.remove("hidden");
  el.newPersonForm.reset();
  el.newPersonForm.querySelector("[type=submit]").classList.remove("hidden");
  el.similarPersonPrompt.classList.add("hidden");
  clearError(el.newPersonError);
  requestAnimationFrame(() => el.newPersonName.focus());
}

async function onCreatePerson(event) {
  event.preventDefault();
  await createNewPerson(false);
}

async function createNewPerson(confirmSimilar) {
  clearError(el.newPersonError);
  matchedPerson = null;
  const name = el.newPersonName.value.trim();
  if (!name) {
    showError(el.newPersonError, "Choose a name first.");
    el.newPersonName.focus();
    return;
  }

  const button = confirmSimilar
    ? el.confirmNewPersonButton
    : el.newPersonForm.querySelector("[type=submit]");
  await withBusy(button, async () => {
    try {
      const data = await api("/api/people", {
        method: "POST",
        body: { name, confirmSimilar },
        includeAuth: false,
        headers: { "x-couple-code": session.code },
      });
      if (data.existing) {
        session.ownerName = data.ownerName ?? session.ownerName;
        await enterAsPerson(data.person.name);
        return;
      }
      session.ownerName = data.ownerName ?? session.ownerName;
      session.people = [...session.people, { ...data.person, linkCount: 0 }];
      await enterAsPerson(data.person.name);
    } catch (error) {
      const candidates = error.payload?.similarPeople ?? [];
      if (error.status === 409 && candidates.length) {
        matchedPerson = candidates[0];
        const person = document.createElement("strong");
        person.textContent = matchedPerson.name;
        el.similarPersonMessage.replaceChildren(
          document.createTextNode("Someone called "), person,
          document.createTextNode(" is already here. Is that you?")
        );
        el.similarPersonPrompt.classList.remove("hidden");
        el.newPersonForm.querySelector("[type=submit]").classList.add("hidden");
      } else {
        showError(el.newPersonError, error.message || "Couldn’t create that name.");
      }
    }
  }, el.newPersonError);
}

function backToPeople() {
  el.newPersonPanel.classList.add("hidden");
  el.identityPicker.classList.remove("hidden");
  clearError(el.newPersonError);
}

function backToPin() {
  session.code = "";
  session.people = [];
  session.ownerName = null;
  el.identityPicker.classList.add("hidden");
  el.newPersonPanel.classList.add("hidden");
  el.loginForm.classList.remove("hidden");
  el.coupleCode.value = "";
  clearError(el.loginError);
  requestAnimationFrame(() => el.coupleCode.focus());
}

function readSavedIdentity() {
  for (const storage of [localStorage, sessionStorage]) {
    try {
      const saved = JSON.parse(storage.getItem("sl.session") ?? "null");
      if (saved?.name && saved?.code) return saved;
    } catch {}
  }
  return null;
}

function saveIdentity(identity, remember) {
  const storage = remember ? localStorage : sessionStorage;
  const otherStorage = remember ? sessionStorage : localStorage;
  otherStorage.removeItem("sl.session");
  storage.setItem("sl.session", JSON.stringify(identity));
  session.remembered = remember;
}

function clearStoredIdentity() {
  localStorage.removeItem("sl.session");
  sessionStorage.removeItem("sl.session");
}

function onLogout() {
  closeUserMenu();
  closePreview({ restoreFocus: false });
  clearStoredIdentity();
  session.name  = "";
  session.code  = "";
  session.links = [];
  session.people = [];
  session.ownerName = null;
  activeFilter = "all";
  activeTag = null;
  el.searchInput.value = "";
  el.filterChips.textContent = "";
  favoriteRevisions.clear();
  persistedFavorites.clear();
  for (const timer of favoriteRemovalTimers.values()) window.clearTimeout(timer);
  favoriteRemovalTimers.clear();
  hideToast();
  el.appView.classList.add("hidden");
  el.loginView.classList.remove("hidden");
  el.loginForm.classList.remove("hidden");
  el.identityPicker.classList.add("hidden");
  el.newPersonPanel.classList.add("hidden");
  el.coupleCode.value  = "";
  clearError(el.loginError);
  resetComposer();
  el.linkFeed.textContent = "";
  el.skeletonFeed.textContent = "";
  el.emptyState.classList.add("hidden");
  el.noResults.classList.add("hidden");

  requestAnimationFrame(() => el.coupleCode.focus());
}

function onSwitchUser() {
  const sharedCode = session.code;
  closeUserMenu();
  closePreview({ restoreFocus: false });
  clearStoredIdentity();
  session.name = "";
  session.links = [];
  session.people = [];
  session.code = sharedCode;
  el.appView.classList.add("hidden");
  el.loginView.classList.remove("hidden");
  api("/api/session", { method: "POST", body: { code: sharedCode }, includeAuth: false })
    .then((data) => showPeoplePicker(data.people, data.ownerName))
    .catch(() => {
      el.loginForm.classList.remove("hidden");
      showError(el.loginError, "Couldn’t load names. Enter the PIN again.");
    });
}

function restoreSession() {
  try {
    const saved = readSavedIdentity();
    if (saved?.name && saved?.code) {
      session.remembered = Boolean(localStorage.getItem("sl.session"));
      session.name = saved.name;
      session.code = saved.code;
      showApp();
      showSkeleton();
      Promise.all([loadLinks(), loadPeople()]).catch(() => {
        clearStoredIdentity();
        hideSkeleton();
        el.appView.classList.add("hidden");
        el.loginView.classList.remove("hidden");
        showError(el.loginError, "Session expired — please enter your details again.");
        el.loginForm.classList.remove("hidden");
        requestAnimationFrame(() => el.coupleCode.focus());
      });
    }
  } catch {
    clearStoredIdentity();
  }
}

/* ══════════════════════════════════════════════════════════════════════
   APP VIEW
══════════════════════════════════════════════════════════════════════ */
function showApp() {
  el.loginView.classList.add("hidden");
  el.appView.classList.remove("hidden");
  el.spaceLabel.textContent = session.name;
  el.spaceLabel.setAttribute("aria-label", `Logged in as ${session.name}`);
  el.userAvatar.textContent = session.name.trim().charAt(0).toLocaleUpperCase() || "?";
  el.userAvatar.style.setProperty("--person-color", personColorFor(session.name));
  el.settingsButton.classList.remove("hidden");
}

function closeUserMenu() {
  el.userDropdown.classList.add("hidden");
  el.userMenuButton.setAttribute("aria-expanded", "false");
}

async function openPeopleSettings() {
  closeUserMenu();
  try {
    const data = await api("/api/people");
    session.people = data.people;
    session.ownerName = data.ownerName;
    renderPeopleSettings(data.people);
    el.settingsDialog.showModal();
  } catch (error) {
    showToast(error.message || "Couldn’t load people.", null, true);
  }
}

function renderPeopleSettings(people) {
  el.mergePeopleList.textContent = "";
  for (const person of people) {
    const row = document.createElement("div");
    row.className = "people-settings-row";
    const name = document.createElement("span");
    name.className = "merge-person-name";
    name.textContent = person.name;
    if (person.name === session.ownerName) {
      const ownerBadge = document.createElement("span");
      ownerBadge.className = "shelf-owner-badge";
      ownerBadge.textContent = "Shelf owner";
      name.append(" ", ownerBadge);
    }
    const count = document.createElement("span");
    count.className = "person-choice-count";
    count.textContent = `${person.linkCount} ${person.linkCount === 1 ? "link" : "links"}`;
    row.append(name, count);
    if (session.name === session.ownerName) {
      const actions = document.createElement("div");
      actions.className = "person-actions";
      const menuButton = document.createElement("button");
      menuButton.type = "button";
      menuButton.className = "person-menu-trigger";
      menuButton.textContent = "⋯";
      menuButton.setAttribute("aria-label", `Actions for ${person.name}`);
      menuButton.setAttribute("aria-haspopup", "menu");
      menuButton.setAttribute("aria-expanded", "false");
      const menu = document.createElement("div");
      menu.className = "person-actions-menu hidden";
      menu.setAttribute("role", "menu");
      for (const [action, label] of [["rename", "Rename"], ["merge", "Merge into another person"], ["remove", "Remove from shelf…"]]) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.personAction = action;
        button.dataset.personName = person.name;
        button.textContent = label;
        button.setAttribute("role", "menuitem");
        if (action === "remove") {
          button.className = "danger-action";
          if (person.name === session.name) { button.disabled = true; button.title = "The shelf owner cannot remove themselves."; }
        }
        menu.append(button);
      }
      actions.append(menuButton, menu);
      row.append(actions);
    }
    el.mergePeopleList.append(row);
  }
}

function closePersonMenus() {
  el.mergePeopleList.querySelectorAll(".person-actions-menu").forEach((menu) => menu.classList.add("hidden"));
  el.mergePeopleList.querySelectorAll(".person-menu-trigger").forEach((button) => button.setAttribute("aria-expanded", "false"));
}

function onPersonSettingsClick(event) {
  const trigger = event.target.closest(".person-menu-trigger");
  if (trigger) {
    const menu = trigger.nextElementSibling;
    const wasOpen = !menu.classList.contains("hidden");
    closePersonMenus();
    if (!wasOpen) { menu.classList.remove("hidden"); trigger.setAttribute("aria-expanded", "true"); }
    return;
  }
  const actionButton = event.target.closest("[data-person-action]");
  if (!actionButton) return;
  const { personAction: action, personName: name } = actionButton.dataset;
  activePersonAction = { action, name, linkCount: session.people.find((p) => p.name === name)?.linkCount ?? 0 };
  closePersonMenus();
  if (action === "rename") {
    el.renamePersonInput.value = name;
    clearError(el.renamePersonError);
    el.settingsDialog.close();
    el.renamePersonDialog.showModal();
    el.renamePersonInput.focus();
  } else if (action === "merge") {
    el.mergePersonMessage.textContent = `Move ${activePersonAction.linkCount} ${activePersonAction.linkCount === 1 ? "link" : "links"} from ${name} into:`;
    el.mergeTargetName.textContent = "";
    for (const person of session.people.filter((p) => p.name !== name)) {
      const option = document.createElement("option"); option.value = person.name; option.textContent = person.name; el.mergeTargetName.append(option);
    }
    clearError(el.mergePersonError);
    el.settingsDialog.close();
    el.mergePersonDialog.showModal();
  } else {
    el.removePersonDialog.querySelector("h2").textContent = `Remove ${name}?`;
    el.keepLinkCount.textContent = String(activePersonAction.linkCount);
    el.deleteLinkCount.textContent = String(activePersonAction.linkCount);
    el.confirmPersonNameInput.value = "";
    document.querySelector('[name="removeLinksChoice"][value="keep"]').checked = true;
    clearError(el.removePersonError);
    updateRemoveConfirmation();
    el.settingsDialog.close();
    el.removePersonDialog.showModal();
  }
}

async function onRenamePerson(event) {
  event.preventDefault();
  if (!activePersonAction) return;
  clearError(el.renamePersonError);
  const oldName = activePersonAction.name;
  const newName = el.renamePersonInput.value.trim();
  await withBusy(el.renamePersonForm.querySelector('[type="submit"]'), async () => {
    const result = await api("/api/people/rename", { method: "POST", body: { oldName, newName } });
    const wasCurrent = session.name === oldName;
    if (wasCurrent) { session.name = result.newName; saveIdentity({ name: session.name, code: session.code }, session.remembered); }
    session.people = result.people;
    session.ownerName = result.ownerName;
    if (wasCurrent) showApp();
    el.renamePersonDialog.close();
    renderPeopleSettings(result.people);
    el.settingsDialog.showModal();
    await loadLinks();
    showToast(`${oldName} renamed to ${result.newName}.`);
  }, el.renamePersonError);
}

async function onMergePerson() {
  if (!activePersonAction) return;
  clearError(el.mergePersonError);
  const sourceName = activePersonAction.name;
  const keepName = el.mergeTargetName.value;
  await withBusy(el.confirmPersonMerge, async () => {
    const result = await api("/api/people/merge", { method: "POST", body: { keepName, sourceNames: [sourceName] } });
    const wasCurrent = session.name === sourceName;
    if (wasCurrent) { session.name = keepName; saveIdentity({ name: keepName, code: session.code }, session.remembered); }
    session.people = result.people; session.ownerName = result.ownerName;
    if (wasCurrent) showApp();
    el.mergePersonDialog.close(); renderPeopleSettings(result.people); el.settingsDialog.showModal(); await loadLinks();
    showToast(`${sourceName} merged into ${keepName}.`);
  }, el.mergePersonError);
}

function updateRemoveConfirmation() {
  const deleting = document.querySelector('[name="removeLinksChoice"][value="delete"]').checked;
  const action = activePersonAction;
  el.confirmPersonNameField.classList.toggle("hidden", !deleting);
  el.confirmPersonNameLabel.textContent = deleting && action ? `Type ${action.name} to confirm` : "";
  el.confirmPersonRemove.textContent = deleting ? `Delete ${action?.linkCount ?? 0} links` : "Remove person";
  el.confirmPersonRemove.classList.toggle("danger-button", deleting);
  el.confirmPersonRemove.disabled = deleting && el.confirmPersonNameInput.value !== action?.name;
}

async function onRemovePerson() {
  if (!activePersonAction || el.confirmPersonRemove.disabled) return;
  clearError(el.removePersonError);
  const { name } = activePersonAction;
  const keepLinks = document.querySelector('[name="removeLinksChoice"][value="keep"]').checked;
  await withBusy(el.confirmPersonRemove, async () => {
    const result = await api("/api/people/remove", { method: "POST", body: { name, keepLinks } });
    session.people = result.people;
    el.removePersonDialog.close();
    renderPeopleSettings(result.people);
    el.settingsDialog.showModal();
    await loadLinks();
    if (keepLinks) showToast(`${name} removed. ${result.keptLinks} links kept.`, { type: "remove-person", token: result.undoToken, duration: 8000 });
    else showToast(`${name} removed. ${result.deletedLinks} links deleted.`);
  }, el.removePersonError);
}

function openMobileSearch() {
  el.headerSearch.classList.add("is-open");
  el.mobileSearchToggle.setAttribute("aria-expanded", "true");
  el.mobileSearchToggle.setAttribute("aria-label", "Close search");
}

function closeMobileSearch() {
  el.headerSearch.classList.remove("is-open");
  el.mobileSearchToggle.setAttribute("aria-expanded", "false");
  el.mobileSearchToggle.setAttribute("aria-label", "Open search");
}

function toggleMobileSearch() {
  if (el.headerSearch.classList.contains("is-open")) {
    closeMobileSearch();
  } else {
    openMobileSearch();
    el.searchInput.focus();
  }
}

/* ══════════════════════════════════════════════════════════════════════
   SKELETON LOADING
══════════════════════════════════════════════════════════════════════ */
function showSkeleton(count = 4) {
  el.skeletonFeed.textContent = "";
  el.skeletonFeed.removeAttribute("aria-hidden");
  const tpl = el.tplSkeleton;
  for (let i = 0; i < count; i++) {
    const frag = tpl.content.cloneNode(true);
    el.skeletonFeed.append(frag);
  }
  el.linkFeed.classList.add("hidden");
}

function hideSkeleton() {
  el.skeletonFeed.textContent = "";
  el.skeletonFeed.setAttribute("aria-hidden", "true");
  el.linkFeed.classList.remove("hidden");
}

/* ══════════════════════════════════════════════════════════════════════
   LOAD + RENDER LINKS
══════════════════════════════════════════════════════════════════════ */
async function loadLinks() {
  const data = await api("/api/links");
  session.links = data.links;
  await loadCollections();
  persistedFavorites.clear();
  favoriteRevisions.clear();
  for (const link of session.links) persistedFavorites.set(link.id, Boolean(link.isFavorite));
  hideSkeleton();
  renderFeed();
}

async function loadCollections() {
  const data = await api("/api/collections");
  session.collections = data.collections || [];
  if (!el.linkCollection) return;
  const selected = el.linkCollection.value;
  el.linkCollection.textContent = "";
  const none = document.createElement("option"); none.value = ""; none.textContent = "No collection"; el.linkCollection.append(none);
  for (const collection of session.collections) {
    const option = document.createElement("option"); option.value = String(collection.id); option.textContent = collection.name; el.linkCollection.append(option);
  }
  if ([...el.linkCollection.options].some((option) => option.value === selected)) el.linkCollection.value = selected;
}

function setShelfView(view, persist = true) {
  shelfView = view === "list" ? "list" : "grid";
  el.gridViewButton?.classList.toggle("is-active", shelfView === "grid");
  el.listViewButton?.classList.toggle("is-active", shelfView === "list");
  el.gridViewButton?.setAttribute("aria-pressed", String(shelfView === "grid"));
  el.listViewButton?.setAttribute("aria-pressed", String(shelfView === "list"));
  if (persist) localStorage.setItem("sl.view", shelfView);
  if (el.linkFeed) renderFeed();
}

async function openCollections() {
  await loadCollections();
  renderCollectionsList();
  clearError(el.collectionError);
  el.collectionsDialog.showModal();
}

function renderCollectionsList() {
  el.collectionsList.textContent = "";
  if (!session.collections.length) {
    const empty = document.createElement("p"); empty.className = "settings-copy"; empty.textContent = "No collections yet. Add one above."; el.collectionsList.append(empty); return;
  }
  session.collections.forEach((collection, index) => {
    const row = document.createElement("div"); row.className = "collection-row"; row.dataset.id = collection.id;
    const input = document.createElement("input"); input.className = "collection-rename-input"; input.maxLength = 40; input.value = collection.name; input.setAttribute("aria-label", `Rename ${collection.name}`);
    const count = document.createElement("span"); count.className = "collection-count"; count.textContent = `${collection.linkCount} links`;
    const up = document.createElement("button"); up.type = "button"; up.className = "view-toggle"; up.dataset.collectionAction = "up"; up.textContent = "↑"; up.disabled = index === 0; up.setAttribute("aria-label", `Move ${collection.name} up`);
    const down = document.createElement("button"); down.type = "button"; down.className = "view-toggle"; down.dataset.collectionAction = "down"; down.textContent = "↓"; down.disabled = index === session.collections.length - 1; down.setAttribute("aria-label", `Move ${collection.name} down`);
    const save = document.createElement("button"); save.type = "button"; save.className = "view-toggle"; save.dataset.collectionAction = "save"; save.textContent = "Save";
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "view-toggle collection-delete"; remove.dataset.collectionAction = "delete"; remove.textContent = "Remove";
    row.append(input, count, up, down, save, remove); el.collectionsList.append(row);
  });
}

async function onCreateCollection(event) {
  event.preventDefault(); clearError(el.collectionError);
  const name = el.collectionNameInput.value.trim(); if (!name) return;
  try { await api("/api/collections", { method: "POST", body: { name } }); el.collectionNameInput.value = ""; await loadCollections(); renderCollectionsList(); renderFeed(); }
  catch (error) { showError(el.collectionError, error.message || "Could not create collection."); }
}

async function onCollectionAction(event) {
  const button = event.target.closest("[data-collection-action]"); if (!button) return;
  const row = button.closest(".collection-row"); const id = Number(row.dataset.id); const index = session.collections.findIndex((item) => item.id === id); const action = button.dataset.collectionAction;
  try {
    if (action === "save") await api(`/api/collections/${id}`, { method: "PATCH", body: { name: row.querySelector("input").value.trim() } });
    if (action === "delete") {
      if (!await showConfirm(`Remove “${session.collections[index].name}”? Its links will stay on the shelf.`)) return;
      await api(`/api/collections/${id}`, { method: "DELETE" });
    }
    if (action === "up" || action === "down") {
      const nextIndex = index + (action === "up" ? -1 : 1);
      const reordered = [...session.collections]; const [moving] = reordered.splice(index, 1); reordered.splice(nextIndex, 0, moving);
      for (const [position, collection] of reordered.entries()) await api(`/api/collections/${collection.id}`, { method: "PATCH", body: { position } });
    }
    await loadCollections(); renderCollectionsList(); renderFeed();
  } catch (error) { showError(el.collectionError, error.message || "Could not update collection."); }
}

async function onMoveCollection(event) {
  event.preventDefault();
  if (activeMoveLinkId === null) return;
  try {
    await api(`/api/links/${activeMoveLinkId}/state`, { method: "PATCH", body: { collectionId: el.moveCollectionSelect.value ? Number(el.moveCollectionSelect.value) : null } });
    el.moveCollectionDialog.close(); activeMoveLinkId = null; await loadLinks();
  } catch (error) { showError(el.moveCollectionError, error.message || "Could not move this link."); }
}

async function loadPeople() {
  const data = await api("/api/people");
  session.people = data.people;
  session.ownerName = data.ownerName;
  el.settingsButton.classList.remove("hidden");
}

function renderFeed() {
  el.linkFeed.textContent = "";
  el.linkFeed.classList.toggle("list-view", shelfView === "list");
  el.linkFeed.classList.toggle("no-date-groups", !groupByDate);
  renderFilterChips();
  el.emptyState.classList.toggle("hidden", session.links.length > 0);
  const query = el.searchInput.value.trim().toLocaleLowerCase();
  const visibleLinks = session.links.filter((link) => {
    if (activeFilter === "archived" ? !link.isArchived : link.isArchived) return false;
    if (activeFilter === "mine" && link.saverName !== session.name) return false;
    if (activeFilter === "favorites" && !link.isFavorite) return false;
    if (activeFilter === "pinned" && !link.isPinned) return false;
    if (activeFilter === "unseen" && !link.isUnseen) return false;
    if (activeFilter.startsWith("person:") && link.saverName !== activeFilter.slice(7)) return false;
    if (activeFilter.startsWith("collection:") && link.collectionId !== Number(activeFilter.slice(11))) return false;
    if (activeTag && !(Array.isArray(link.tags) ? link.tags : []).includes(activeTag)) return false;
    if (!query) return true;
    const searchable = [
      link.title, link.url, link.note, link.description, link.siteName,
      ...(Array.isArray(link.tags) ? link.tags : []),
    ].filter(Boolean).join(" ").toLocaleLowerCase();
    return searchable.includes(query);
  });
  el.noResults.classList.toggle("hidden", session.links.length === 0 || visibleLinks.length > 0);
  if (session.links.length > 0 && visibleLinks.length === 0) {
    el.noResults.querySelector("span").textContent = "No links match. Clear filters";
  }

  if (!visibleLinks.length) return;

  if (!groupByDate) {
    const group = document.createElement("section");
    group.className = "day-group no-date-group";
    const container = document.createElement("ol");
    container.className = "day-items";
    container.setAttribute("role", "list");
    visibleLinks.forEach((link, index) => container.append(buildLinkItem(link, index)));
    group.append(container);
    el.linkFeed.append(group);
    return;
  }

  // Group by calendar day
  const groups = new Map();
  for (const link of visibleLinks) {
    const key = toDayKey(link.createdAt);
    if (!groups.has(key)) {
      groups.set(key, { label: toDayLabel(link.createdAt), isRecent: isToday(link.createdAt), links: [] });
    }
    groups.get(key).links.push(link);
  }

  let itemIndex = 0;
  for (const { label, isRecent, links } of groups.values()) {
    const groupFrag = el.tplDayGroup.content.cloneNode(true);
    const heading   = groupFrag.querySelector(".day-label");
    heading.querySelector(".day-title").textContent = label;
    heading.querySelector(".day-count").textContent = `${links.length} ${links.length === 1 ? "link" : "links"}`;
    if (isRecent) heading.setAttribute("data-recent", "");

    const container = groupFrag.querySelector(".day-items");
    for (const link of links) {
      const itemFrag = buildLinkItem(link, itemIndex);
      container.append(itemFrag);
      itemIndex++;
    }
    el.linkFeed.append(groupFrag);
  }
}

function renderFilterChips() {
  const people = [...new Set(session.links.map((link) => link.saverName))];
  const primaryFilters = [
    { key: "all", label: "All", count: session.links.filter((link) => !link.isArchived).length },
    { key: "mine", label: "Mine", count: session.links.filter((link) => !link.isArchived && link.saverName === session.name).length },
    { key: "favorites", label: "★ Favorites", count: session.links.filter((link) => link.isFavorite).length },
  ];
  const secondaryFilters = [
    ...people.filter((name) => name !== session.name).map((name) => ({
      key: `person:${name}`,
      label: name,
      count: session.links.filter((link) => link.saverName === name).length,
    })),
    { key: "pinned", label: "Pinned", count: session.links.filter((link) => !link.isArchived && link.isPinned).length },
    { key: "unseen", label: "Unseen", count: session.links.filter((link) => !link.isArchived && link.isUnseen).length },
    { key: "archived", label: "Archived", count: session.links.filter((link) => link.isArchived).length },
  ];
  const tags = [...new Set(session.links.flatMap((link) => Array.isArray(link.tags) ? link.tags : []))]
    .sort((a, b) => a.localeCompare(b));
  const collections = session.collections.map((collection) => ({ key: `collection:${collection.id}`, label: collection.name, count: collection.linkCount }));
  for (const group of [el.filterChips, el.secondaryFilterChips, el.collectionChips]) group.textContent = "";
  const appendFilters = (target, filters) => {
    for (const filter of filters) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "filter-chip";
      button.dataset.filter = filter.key;
      button.setAttribute("aria-pressed", String(!activeTag && activeFilter === filter.key));
      button.append(document.createTextNode(filter.label));
      const count = document.createElement("span");
      count.className = "filter-count";
      count.textContent = String(filter.count);
      button.append(count);
      target.append(button);
    }
  };
  appendFilters(el.filterChips, primaryFilters);
  const desktopSecondaryStart = el.filterChips.children.length;
  appendFilters(el.filterChips, secondaryFilters);
  for (const button of [...el.filterChips.children].slice(desktopSecondaryStart)) button.classList.add("is-secondary");
  appendFilters(el.secondaryFilterChips, secondaryFilters);
  appendFilters(el.collectionChips, collections);
  for (const tag of tags) {
    for (const target of [el.filterChips, el.secondaryFilterChips]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "filter-chip tag-filter-chip";
      if (target === el.filterChips) button.classList.add("is-secondary");
      button.dataset.tagFilter = tag;
      button.setAttribute("aria-pressed", String(activeTag === tag));
      button.append(document.createTextNode(`# ${tag}`));
      const count = document.createElement("span");
      count.className = "filter-count";
      count.textContent = String(session.links.filter((link) => (link.tags || []).includes(tag)).length);
      button.append(count);
      target.append(button);
    }
  }
  const hasMoreFilters = Boolean(activeTag || !groupByDate || ["pinned", "unseen", "archived"].includes(activeFilter) || activeFilter.startsWith("person:"));
  el.filtersButton.classList.toggle("has-active", hasMoreFilters);
  el.filtersButton.setAttribute("aria-pressed", String(hasMoreFilters));
  el.collectionsMenu.querySelector("summary").classList.toggle("has-active", activeFilter.startsWith("collection:"));
}

function buildLinkItem(link, index = 0) {
  const frag  = el.tplLink.content.cloneNode(true);
  const item  = frag.querySelector(".link-item");
  const faviconTile = frag.querySelector(".favicon-tile");
  const favicon = frag.querySelector(".site-favicon");
  const title = frag.querySelector(".link-title");
  const note  = frag.querySelector(".link-note");
  const meta  = frag.querySelector(".link-meta");
  const domainRow = frag.querySelector(".link-domain-row");
  const faviconLetter = frag.querySelector(".favicon-letter");
  const editTitleBtn = frag.querySelector(".edit-title-link");
  const editDetailsBtn = frag.querySelector(".edit-details-link");
  const deleteBtn = frag.querySelector(".delete-link");
  const favoriteBtn = frag.querySelector(".favorite-link");
  const tags = frag.querySelector(".link-tags");

  item.dataset.id = link.id;
  item.classList.toggle("is-pinned", Boolean(link.isPinned));
  item.classList.toggle("is-archived", Boolean(link.isArchived));
  const displayTitle = displayTitleFor(link);
  item.setAttribute("aria-label", `Open ${displayTitle}`);

  // Stagger entrance animation
  item.style.animationDelay = `${Math.min(index * 40, 280)}ms`;

  // Use the site's own favicon with a local link glyph if it has no icon.
  favicon.src = link.faviconUrl || new URL("/favicon.ico", link.url).href;
  faviconLetter.textContent = domainOf(link.url).charAt(0).toLocaleUpperCase() || "↗";
  favicon.addEventListener("error", () => {
    faviconTile.classList.add("is-fallback");
    favicon.classList.add("hidden");
    faviconLetter.classList.remove("hidden");
  }, { once: true });

  // Link content
  title.textContent = displayTitle;
  if (link.isUnseen) {
    const badge = document.createElement("span"); badge.className = "link-state-badge unseen-badge"; badge.textContent = "NEW"; title.before(badge);
  }
  if (link.isPinned) {
    const badge = document.createElement("span"); badge.className = "link-state-badge pinned-badge"; badge.textContent = "Pinned"; title.before(badge);
  }

  const linkTags = Array.isArray(link.tags) ? link.tags : [];
  if (linkTags.length) {
    tags.classList.remove("hidden");
    for (const tag of linkTags) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "tag-chip";
      chip.dataset.tagFilter = tag;
      chip.setAttribute("aria-label", `Filter by tag ${tag}`);
      chip.textContent = tag;
      tags.append(chip);
    }
  }

  if (link.note) {
    note.textContent = link.note;
  } else {
    note.remove();
  }

  // Keep the domain distinct from the saver and time footer.
  const domainSpan = document.createElement("a");
  domainSpan.className = "link-domain-open";
  domainSpan.href = link.url;
  domainSpan.target = "_blank";
  domainSpan.rel = "noopener noreferrer";
  domainSpan.textContent = domainOf(link.url);
  const openIcon = document.createElement("span");
  openIcon.setAttribute("aria-hidden", "true");
  openIcon.textContent = " ↗";
  domainSpan.append(openIcon);
  domainRow.append(domainSpan);

  const saverSpan = document.createElement("span");
  saverSpan.className = "author-dot";
  saverSpan.style.setProperty("--person-color", personColorFor(link.saverName));
  saverSpan.textContent = link.saverName;
  if (link.saverName === "Former member") saverSpan.classList.add("former-member");

  const timeSpan = document.createElement("time");
  timeSpan.dateTime = link.createdAt;
  timeSpan.textContent = formatTime(link.createdAt);

  meta.append(saverSpan, timeSpan);

  // Editing and deletion stay limited to the original saver.
  const isMine = link.saverName === session.name;
  favoriteBtn.textContent = link.isFavorite ? "★" : "☆";
  favoriteBtn.setAttribute("aria-pressed", String(Boolean(link.isFavorite)));
  favoriteBtn.setAttribute("aria-label", link.isFavorite ? "Remove from favorites" : "Add to favorites");
  favoriteBtn.title = link.isFavorite ? "Remove from favorites" : "Add to favorites";
  editTitleBtn?.classList.toggle("hidden", !isMine);
  editDetailsBtn?.classList.toggle("hidden", !isMine);
  deleteBtn?.classList.toggle("hidden", !isMine);
  const pinBtn = frag.querySelector(".pin-link");
  const archiveBtn = frag.querySelector(".archive-link");
  if (pinBtn) pinBtn.textContent = link.isPinned ? "Unpin" : "Pin to top";
  if (archiveBtn) archiveBtn.textContent = link.isArchived ? "Restore from archive" : "Archive link";

  return frag;
}

/* ══════════════════════════════════════════════════════════════════════
   FEED INTERACTION
══════════════════════════════════════════════════════════════════════ */
async function onFeedClick(e) {
  const menuToggle = e.target.closest(".menu-toggle");
  const previewBtn = e.target.closest(".preview-link");
  const editTitleBtn = e.target.closest(".edit-title-link");
  const editDetailsBtn = e.target.closest(".edit-details-link");
  const deleteBtn = e.target.closest(".delete-link");
  const favoriteBtn = e.target.closest(".favorite-link");
  const copyBtn = e.target.closest(".copy-link");
  const pinBtn = e.target.closest(".pin-link");
  const archiveBtn = e.target.closest(".archive-link");
  const collectionBtn = e.target.closest(".collection-link");
  const tagButton = e.target.closest("[data-tag-filter]");
  const item    = e.target.closest(".link-item");

  if (!item) return;

  const link = session.links.find((l) => l.id === Number(item.dataset.id));
  if (!link) return;

  if (tagButton) {
    e.preventDefault();
    hideToast();
    activeFilter = "all";
    activeTag = tagButton.dataset.tagFilter;
    renderFeed();
    return;
  }

  if (e.target.closest("a")) return;
  if ((e.ctrlKey || e.metaKey) && !e.target.closest("button, input, textarea, select")) {
    e.preventDefault();
    window.open(link.url, "_blank", "noopener,noreferrer");
    return;
  }

  if (menuToggle) {
    const menu = item.querySelector(".link-menu");
    const opening = menu.classList.contains("hidden");
    closeLinkMenus();
    menu.classList.toggle("hidden", !opening);
    menuToggle.setAttribute("aria-expanded", String(opening));
    item.classList.toggle("menu-open", opening);
    return;
  }

  if (copyBtn) {
    try {
      await navigator.clipboard.writeText(link.url);
      setStatus("Link copied.");
    } catch {
      showStatusError("Could not copy this link.");
    }
    return;
  }

  if (favoriteBtn) {
    const previousFavorite = Boolean(link.isFavorite);
    setFavorite(link, !previousFavorite, { showToast: true, previousFavorite });
    return;
  }

  if (pinBtn || archiveBtn || collectionBtn) {
    closeLinkMenus();
    try {
      let body;
      if (pinBtn) body = { isPinned: !link.isPinned };
      if (archiveBtn) body = { isArchived: !link.isArchived };
      if (collectionBtn) {
        activeMoveLinkId = link.id;
        el.moveCollectionSelect.textContent = "";
        const none = document.createElement("option"); none.value = ""; none.textContent = "No collection"; el.moveCollectionSelect.append(none);
        session.collections.forEach((collection) => { const option = document.createElement("option"); option.value = String(collection.id); option.textContent = collection.name; el.moveCollectionSelect.append(option); });
        el.moveCollectionSelect.value = link.collectionId ? String(link.collectionId) : "";
        clearError(el.moveCollectionError); el.moveCollectionDialog.showModal(); return;
      }
      await api(`/api/links/${link.id}/state`, { method: "PATCH", body });
      await loadLinks();
    } catch (error) { showStatusError(error.message || "Could not update this link."); }
    return;
  }

  if (previewBtn) {
    closeLinkMenus();
    openPreview(link, item);
    return;
  }

  if (editTitleBtn || editDetailsBtn) {
    closeLinkMenus();
    startEdit(link, editTitleBtn ? "title" : "note");
    return;
  }

  if (deleteBtn) {
    closeLinkMenus();
    const confirmed = await showConfirm(`"${displayTitleFor(link)}" will be removed from your shared space.`);
    if (!confirmed) return;
    try {
      await api(`/api/links/${link.id}`, { method: "DELETE" });
      await loadLinks();
    } catch (error) {
      showStatusError(error.message || "Could not delete. Please try again.");
    }
    return;
  }

  window.open(link.url, "_blank", "noopener,noreferrer");
}

function onFeedAuxClick(event) {
  if (event.button !== 1) return;
  const item = event.target.closest(".link-item");
  if (!item || event.target.closest("a, button")) return;
  const link = session.links.find((entry) => entry.id === Number(item.dataset.id));
  if (!link) return;
  event.preventDefault();
  window.open(link.url, "_blank", "noopener,noreferrer");
}

function onFeedKeydown(event) {
  const item = event.target.closest(".link-item");
  if (!item || event.target !== item || !["Enter", " "].includes(event.key)) return;
  event.preventDefault();
  const link = session.links.find((entry) => entry.id === Number(item.dataset.id));
  if (link) window.open(link.url, "_blank", "noopener,noreferrer");
}

function onGlobalKeydown(event) {
  if (activePreviewId !== null) {
    if (event.key === "Escape") {
      event.preventDefault();
      closePreview();
      closeLinkMenus();
      if (el.searchInput.value) {
        el.searchInput.value = "";
        renderFeed();
      }
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      movePreview(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Tab") trapPreviewFocus(event);
    return;
  }

  if (event.key === "Escape") {
    closeLinkMenus();
    const userMenuWasOpen = !el.userDropdown.classList.contains("hidden");
    closeUserMenu();
    if (userMenuWasOpen) el.userMenuButton.focus();
    if (el.searchInput.value) {
      el.searchInput.value = "";
      renderFeed();
    }
    const mobileSearchWasOpen = el.headerSearch.classList.contains("is-open");
    closeMobileSearch();
    if (mobileSearchWasOpen) el.mobileSearchToggle.focus();
  }
  if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    if (window.matchMedia("(max-width: 599px)").matches) openMobileSearch();
    el.searchInput.focus();
  }
}

function openPreview(link, opener, { focus = true } = {}) {
  const isAlreadyOpen = !el.previewBackdrop.classList.contains("hidden");
  activePreviewId = link.id;
  if (link.isUnseen) {
    link.isUnseen = false;
    renderFeed();
    api(`/api/links/${link.id}/seen`, { method: "POST" }).catch(() => {});
  }
  if (!isAlreadyOpen) previewOpener = opener;
  el.previewBackdrop.classList.remove("hidden");
  document.body.classList.add("preview-open");
  renderPreviewPanel(link);
  if (!link.metadataFetchedAt || !link.previewImage) ensurePreviewMetadata(link);
  if (focus && !isAlreadyOpen) requestAnimationFrame(() => el.previewPanel.focus());
}

function closePreview({ restoreFocus = true } = {}) {
  if (el.previewBackdrop.classList.contains("hidden")) return;
  el.previewBackdrop.classList.add("hidden");
  document.body.classList.remove("preview-open");
  activePreviewId = null;
  const opener = previewOpener;
  if (restoreFocus) requestAnimationFrame(() => opener?.isConnected ? opener.focus() : el.searchInput.focus());
  previewOpener = null;
}

function renderPreviewPanel(link) {
  el.previewTitle.textContent = displayTitleFor(link);
  el.previewMeta.textContent = `${domainOf(link.url)} · ${link.saverName} · ${formatTime(link.createdAt)}`;
  el.previewOpenSite.href = link.url;
  el.previewDescription.textContent = link.description || "";
  el.previewDescription.classList.toggle("hidden", !link.description);
  el.previewNote.textContent = link.note || "";
  el.previewNote.classList.toggle("hidden", !link.note);
  el.previewSkeleton.classList.toggle("hidden", Boolean(link.metadataFetchedAt));
  el.previewLoadingLines.classList.toggle("hidden", Boolean(link.metadataFetchedAt));
  setImageFrame(
    el.previewImage,
    el.previewImageFallback,
    el.previewFavicon,
    el.previewFallbackGlyph,
    el.previewFallbackDomain,
    link.previewImage,
    link.faviconUrl || faviconFor(link.url),
    domainOf(link.url),
  );

  el.previewTags.textContent = "";
  const tags = Array.isArray(link.tags) ? link.tags : [];
  el.previewTags.classList.toggle("hidden", !tags.length);
  for (const tag of tags) {
    const chip = document.createElement("span");
    chip.className = "tag-chip";
    chip.textContent = tag;
    el.previewTags.append(chip);
  }

  const isMine = link.saverName === session.name;
  el.previewFavorite.textContent = link.isFavorite ? "★ Favorited" : "☆ Favorite";
  el.previewFavorite.setAttribute("aria-pressed", String(Boolean(link.isFavorite)));
  el.previewFavorite.setAttribute("aria-label", link.isFavorite ? "Remove from favorites" : "Add to favorites");
  el.previewPanel.querySelector('[data-panel-action="edit"]').classList.toggle("hidden", !isMine);
  el.previewPanel.querySelector('[data-panel-action="delete"]').classList.toggle("hidden", !isMine);
}

function ensurePreviewMetadata(link) {
  const fetchedAt = Date.parse(link.metadataFetchedAt || "");
  const metadataIsFresh = Number.isFinite(fetchedAt) && Date.now() - fetchedAt < 24 * 60 * 60 * 1000;
  if (metadataIsFresh || metadataLoads.has(link.id)) return metadataLoads.get(link.id);
  const request = api(`/api/links/${link.id}/metadata`, { method: "POST" })
    .then(({ link: updated }) => {
      Object.assign(link, {
        ogTitle: updated.ogTitle,
        previewImage: updated.previewImage,
        description: updated.description,
        siteName: updated.siteName,
        faviconUrl: updated.faviconUrl,
        metadataFetchedAt: updated.metadataFetchedAt,
      });
      if (activePreviewId === link.id) renderPreviewPanel(link);
    })
    .catch(() => {
      // Leave the saved title and domain visible if the metadata service is unavailable.
      link.metadataFetchedAt = new Date().toISOString();
      if (activePreviewId === link.id) renderPreviewPanel(link);
    })
    .finally(() => metadataLoads.delete(link.id));
  metadataLoads.set(link.id, request);
  return request;
}

function displayTitleFor(link) {
  const fetchedTitle = link.ogTitle || link.title;
  const title = link.title && link.title !== link.url && link.title !== fetchedTitle ? link.title : fetchedTitle;
  if (!title || title === link.url || title.trim().length < 4 || /^(home|homepage|untitled|website)$/i.test(title.trim())) return domainOf(link.url);
  return title;
}

function faviconFor(url) {
  try { return new URL("/favicon.ico", url).href; } catch { return ""; }
}

function setImageFrame(image, fallback, favicon, fallbackGlyph, domainLabel, imageUrl, faviconUrl, domain) {
  image.onerror = () => {
    image.classList.add("hidden");
    fallback.classList.remove("hidden");
  };
  image.onload = () => fallback.classList.add("hidden");
  favicon.onerror = () => {
    favicon.classList.add("hidden");
    fallbackGlyph?.classList.remove("hidden");
  };
  favicon.onload = () => {
    favicon.classList.remove("hidden");
    fallbackGlyph?.classList.add("hidden");
  };
  favicon.classList.remove("hidden");
  fallbackGlyph?.classList.add("hidden");
  favicon.src = faviconUrl || "";
  domainLabel.textContent = domain;
  if (imageUrl) {
    image.src = imageUrl;
    image.classList.remove("hidden");
    fallback.classList.add("hidden");
  } else {
    image.removeAttribute("src");
    image.classList.add("hidden");
    fallback.classList.remove("hidden");
  }
}

function movePreview(direction) {
  const rows = [...el.linkFeed.querySelectorAll(".link-item")];
  const currentIndex = rows.findIndex((row) => Number(row.dataset.id) === activePreviewId);
  const nextRow = rows[currentIndex + direction];
  if (!nextRow) return;
  const nextLink = session.links.find((link) => link.id === Number(nextRow.dataset.id));
  if (nextLink) openPreview(nextLink, nextRow, { focus: false });
}

function trapPreviewFocus(event) {
  const focusables = [...el.previewPanel.querySelectorAll('a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])')]
    .filter((element) => !element.classList.contains("hidden") && element.getClientRects().length);
  if (!focusables.length) {
    event.preventDefault();
    el.previewPanel.focus();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && (document.activeElement === first || !el.previewPanel.contains(document.activeElement))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !el.previewPanel.contains(document.activeElement))) {
    event.preventDefault();
    first.focus();
  }
}

function onPreviewPanelClick(event) {
  const button = event.target.closest("[data-panel-action]");
  if (!button) return;
  const link = session.links.find((entry) => entry.id === activePreviewId);
  if (!link) return;
  const action = button.dataset.panelAction;
  if (action === "favorite") {
    setFavorite(link, !link.isFavorite, { showToast: true, previousFavorite: link.isFavorite });
  } else if (action === "copy") {
    navigator.clipboard.writeText(link.url)
      .then(() => showToast("Link copied."))
      .catch(() => showToast("Could not copy this link.", null, true));
  } else if (action === "edit") {
    returnToPreviewId = link.id;
    closePreview({ restoreFocus: false });
    startEdit(link);
  } else if (action === "delete") {
    deleteLinkFromPreview(link);
  }
}

async function deleteLinkFromPreview(link) {
  const confirmed = await showConfirm(`"${displayTitleFor(link)}" will be removed from your shared space.`);
  if (!confirmed) return;
  try {
    await api(`/api/links/${link.id}`, { method: "DELETE" });
    closePreview({ restoreFocus: false });
    await loadLinks();
    const firstRow = el.linkFeed.querySelector(".link-item");
    (firstRow || el.searchInput).focus();
  } catch (error) {
    showToast(error.message || "Could not delete. Please try again.", null, true);
  }
}

function closeLinkMenus() {
  document.querySelectorAll(".link-menu").forEach((menu) => menu.classList.add("hidden"));
  document.querySelectorAll(".menu-toggle").forEach((button) => button.setAttribute("aria-expanded", "false"));
  document.querySelectorAll(".link-item.menu-open").forEach((item) => item.classList.remove("menu-open"));
}

function setFavorite(link, isFavorite, { showToast: shouldShowToast = false, previousFavorite = link.isFavorite } = {}) {
  if (Boolean(link.isFavorite) === isFavorite) return;

  link.isFavorite = isFavorite;
  const revision = (favoriteRevisions.get(link.id) ?? 0) + 1;
  favoriteRevisions.set(link.id, revision);
  const row = updateFavoriteRow(link);

  const isRemovingFromFavorites = activeFilter === "favorites" && !isFavorite;
  if (row) row.classList.toggle("favorite-pending-removal", isRemovingFromFavorites && shouldShowToast);
  if (isFavorite || !isRemovingFromFavorites || !shouldShowToast) clearFavoriteRemovalTimer(link.id);

  if (shouldShowToast && isFavorite) {
    showToast("Added to favorites", {
      type: "added",
      linkId: link.id,
      previousFavorite,
    });
  } else if (shouldShowToast && isRemovingFromFavorites) {
    showToast("Removed from favorites", {
      type: "removed",
      linkId: link.id,
      previousFavorite,
    });
    scheduleFavoriteRemoval(link.id);
  } else if (!isFavorite && activeFilter === "favorites") {
    hideToast();
    removeFavoriteRow(link.id);
  }

  persistFavorite(link, isFavorite, revision, previousFavorite);
}

function updateFavoriteRow(link) {
  const row = el.linkFeed.querySelector(`[data-id="${link.id}"]`);
  const button = row?.querySelector(".favorite-link");
  if (button) {
    button.textContent = link.isFavorite ? "★" : "☆";
    button.setAttribute("aria-pressed", String(Boolean(link.isFavorite)));
    button.setAttribute("aria-label", link.isFavorite ? "Remove from favorites" : "Add to favorites");
    button.title = link.isFavorite ? "Remove from favorites" : "Add to favorites";
  }
  updateFavoritesCount();
  if (activePreviewId === link.id) updatePreviewFavorite(link);
  return row;
}

function updatePreviewFavorite(link) {
  el.previewFavorite.textContent = link.isFavorite ? "★ Favorited" : "☆ Favorite";
  el.previewFavorite.setAttribute("aria-pressed", String(Boolean(link.isFavorite)));
  el.previewFavorite.setAttribute("aria-label", link.isFavorite ? "Remove from favorites" : "Add to favorites");
}

function updateFavoritesCount() {
  const chip = el.filterChips.querySelector('[data-filter="favorites"] .filter-count');
  if (chip) chip.textContent = String(session.links.filter((link) => link.isFavorite).length);
}

function persistFavorite(link, isFavorite, revision, previousFavorite) {
  const priorSave = favoriteSaveQueues.get(link.id) ?? Promise.resolve();
  const requestHeaders = {
    "x-partner-name": session.name,
    "x-couple-code": session.code,
    "x-sharelink-action": "favorite",
    "x-sharelink-favorite": String(isFavorite),
  };
  const save = priorSave.catch(() => {}).then(async () => {
    await api(`/api/links/${link.id}`, {
      method: "PATCH",
      headers: requestHeaders,
      includeAuth: false,
    });
    persistedFavorites.set(link.id, isFavorite);
  }).catch((error) => {
    if (favoriteRevisions.get(link.id) !== revision) return;
    link.isFavorite = persistedFavorites.get(link.id) ?? previousFavorite;
    const row = updateFavoriteRow(link);
    const remainsPending = !link.isFavorite && activeFilter === "favorites";
    if (row) row.classList.toggle("favorite-pending-removal", remainsPending);
    hideToast();
    showToast(error.message || "Could not update favorite.", remainsPending
      ? { type: "removed", linkId: link.id, undo: false }
      : null, true);
    if (remainsPending) scheduleFavoriteRemoval(link.id);
  }).finally(() => {
    if (favoriteSaveQueues.get(link.id) === save) favoriteSaveQueues.delete(link.id);
    if (!link.isFavorite && activeFilter === "favorites" && rowIsPendingRemoval(link.id) && activeFavoriteToast?.linkId !== link.id) {
      removeFavoriteRow(link.id);
    }
  });
  favoriteSaveQueues.set(link.id, save);
}

function rowIsPendingRemoval(linkId) {
  return Boolean(el.linkFeed.querySelector(`[data-id="${linkId}"].favorite-pending-removal`));
}

function showToast(message, favoriteAction = null, isError = false) {
  window.clearTimeout(toastTimer);
  activeFavoriteToast = favoriteAction;
  el.toastMessage.textContent = message;
  const hasUndo = Boolean(favoriteAction && favoriteAction.undo !== false);
  el.toastUndo.classList.toggle("hidden", !hasUndo);
  el.toastSeparator.classList.toggle("hidden", !hasUndo);
  el.toast.classList.toggle("is-error", isError);
  el.toast.classList.remove("hidden");
  toastTimer = window.setTimeout(() => {
    hideToast();
  }, favoriteAction?.duration ?? 5000);
}

function scheduleFavoriteRemoval(linkId) {
  clearFavoriteRemovalTimer(linkId);
  favoriteRemovalTimers.set(linkId, window.setTimeout(() => {
    favoriteRemovalTimers.delete(linkId);
    expireFavoriteRemoval(linkId);
  }, 5000));
}

function clearFavoriteRemovalTimer(linkId) {
  const timer = favoriteRemovalTimers.get(linkId);
  if (timer) window.clearTimeout(timer);
  favoriteRemovalTimers.delete(linkId);
}

function hideToast() {
  window.clearTimeout(toastTimer);
  toastTimer = 0;
  activeFavoriteToast = null;
  el.toast.classList.add("hidden");
  el.toast.classList.remove("is-error");
}

async function undoFavoriteChange() {
  const action = activeFavoriteToast;
  if (!action) return;
  hideToast();
  if (action.type === "remove-person") {
    try {
      const result = await api("/api/people/undo-remove", { method: "POST", body: { token: action.token } });
      session.people = result.people;
      await loadLinks();
      showToast(`${result.name} restored. ${result.restoredLinks} links returned.`);
    } catch (error) {
      showToast(error.message || "Couldn’t undo removal.", null, true);
    }
    return;
  }
  const link = session.links.find((entry) => entry.id === action.linkId);
  if (link) setFavorite(link, action.previousFavorite, { showToast: false });
}

function expireFavoriteRemoval(linkId) {
  const removeIfStillPending = () => {
    const link = session.links.find((entry) => entry.id === linkId);
    if (activeFilter === "favorites" && link && !link.isFavorite && rowIsPendingRemoval(linkId)) {
      removeFavoriteRow(linkId);
    }
  };
  const save = favoriteSaveQueues.get(linkId);
  if (save) save.then(removeIfStillPending);
  else removeIfStillPending();
}

function removeFavoriteRow(linkId) {
  const row = el.linkFeed.querySelector(`[data-id="${linkId}"]`);
  if (!row) return;
  const group = row.closest(".day-group");
  row.remove();
  if (group && !group.querySelector(".link-item")) group.remove();
  if (activeFilter === "favorites" && !el.linkFeed.querySelector(".link-item")) {
    el.noResults.querySelector("span").textContent = "No links match. Clear filters";
    el.noResults.classList.remove("hidden");
  }
}

/* ══════════════════════════════════════════════════════════════════════
   COMPOSER
══════════════════════════════════════════════════════════════════════ */
function expandComposer() {
  el.composerExtra.classList.remove("hidden");
  el.extrasToggle.setAttribute("aria-expanded", "true");
  el.extrasToggle.innerHTML = 'Hide note or tags <span aria-hidden="true">−</span>';
}

function collapseComposer() {
  el.composerExtra.classList.add("hidden");
  el.extrasToggle.setAttribute("aria-expanded", "false");
  el.extrasToggle.innerHTML = 'Add note or tags <span aria-hidden="true">+</span>';
}

function onComposerUrlInput() {
  const rawUrl = el.urlInput.value.trim();
  if (el.titleInput.value === autoFetchedTitle) el.titleInput.value = "";
  autoFetchedTitle = "";
  const revision = ++metadataPreviewRevision;
  window.clearTimeout(metadataPreviewTimer);
  if (!rawUrl) {
    el.composerPreview.classList.add("hidden");
    el.composerPreviewLoading.classList.add("hidden");
    autoFetchedTitle = "";
    return;
  }

  let url;
  try {
    url = new URL(rawUrl);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname) throw new Error("Invalid URL");
  } catch {
    el.composerPreview.classList.add("hidden");
    return;
  }

  expandComposer();
  el.composerPreview.classList.remove("hidden");
  el.composerDomain.textContent = url.hostname.replace(/^www\./, "");
  el.composerPreviewLoading.classList.remove("hidden");
  el.composerFavicon.classList.remove("hidden");
  el.composerFaviconLetter.classList.add("hidden");
  el.composerFaviconLetter.textContent = url.hostname.charAt(0).toLocaleUpperCase();
  el.composerFavicon.src = faviconFor(url.toString());
  el.composerFavicon.onerror = () => {
    el.composerFavicon.classList.add("hidden");
    el.composerFaviconLetter.classList.remove("hidden");
  };
  el.composerFavicon.onload = () => {
    el.composerFavicon.classList.remove("hidden");
    el.composerFaviconLetter.classList.add("hidden");
  };
  metadataPreviewTimer = window.setTimeout(async () => {
    try {
      const { metadata } = await api("/api/preview-metadata", { method: "POST", body: { url: url.toString() } });
      if (revision !== metadataPreviewRevision || el.urlInput.value.trim() !== rawUrl) return;
      el.composerDomain.textContent = url.hostname.replace(/^www\./, "");
      if (metadata.favicon) {
        el.composerFavicon.classList.remove("hidden");
        el.composerFavicon.src = metadata.favicon;
      }
      const rawTitle = metadata.title || "";
      const nextTitle = !rawTitle || rawTitle.trim().length < 4 || /^(home|homepage|untitled|website)$/i.test(rawTitle.trim())
        ? url.hostname.replace(/^www\./, "")
        : rawTitle;
      if (nextTitle && (!el.titleInput.value.trim() || el.titleInput.value === autoFetchedTitle)) {
        el.titleInput.value = nextTitle;
        autoFetchedTitle = nextTitle;
      }
    } catch {
      // The URL and domain remain useful when a site blocks metadata requests.
    } finally {
      if (revision === metadataPreviewRevision) el.composerPreviewLoading.classList.add("hidden");
    }
  }, 360);
}

function tagValues() {
  return el.tagsInput.value.split(",").map((tag) => tag.trim()).filter(Boolean);
}

function setTagValues(values) {
  const unique = [];
  for (const value of values) {
    const tag = String(value).trim().replace(/,/g, "").slice(0, 24);
    if (tag && !unique.some((existing) => existing.toLocaleLowerCase() === tag.toLocaleLowerCase()) && unique.length < 10) unique.push(tag);
  }
  el.tagsInput.value = unique.join(", ");
  el.tagChipList.textContent = "";
  for (const tag of unique) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag-entry-chip";
    chip.dataset.removeTag = tag;
    chip.setAttribute("aria-label", `Remove tag ${tag}`);
    chip.append(document.createTextNode(`${tag} `));
    const removeMark = document.createElement("span");
    removeMark.setAttribute("aria-hidden", "true");
    removeMark.textContent = "×";
    chip.append(removeMark);
    el.tagChipList.append(chip);
  }
  renderTagSuggestions();
}

function addTag(value) {
  const values = tagValues();
  values.push(value);
  setTagValues(values);
  el.tagEntryInput.value = "";
  el.tagEntryInput.focus();
}

function onTagEntryKeydown(event) {
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    if (el.tagEntryInput.value.trim()) addTag(el.tagEntryInput.value);
  } else if (event.key === "Backspace" && !el.tagEntryInput.value && tagValues().length) {
    const values = tagValues();
    values.pop();
    setTagValues(values);
  }
}

function onTagChipClick(event) {
  const chip = event.target.closest("[data-remove-tag]");
  if (!chip) return;
  setTagValues(tagValues().filter((tag) => tag !== chip.dataset.removeTag));
}

function renderTagSuggestions() {
  if (!el.tagSuggestions) return;
  const query = el.tagEntryInput.value.trim().toLocaleLowerCase();
  const selected = new Set(tagValues().map((tag) => tag.toLocaleLowerCase()));
  const tags = [...new Set(session.links.flatMap((link) => Array.isArray(link.tags) ? link.tags : []))]
    .filter((tag) => !selected.has(tag.toLocaleLowerCase()) && (!query || tag.toLocaleLowerCase().includes(query)))
    .slice(0, 6);
  el.tagSuggestions.textContent = "";
  for (const tag of tags) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tag-suggestion";
    button.dataset.tagSuggestion = tag;
    button.textContent = tag;
    el.tagSuggestions.append(button);
  }
  el.tagSuggestions.classList.toggle("hidden", !tags.length);
}

function onTagSuggestionClick(event) {
  const button = event.target.closest("[data-tag-suggestion]");
  if (button) addTag(button.dataset.tagSuggestion);
}

function clearFilters() {
  hideToast();
  activeFilter = "all";
  activeTag = null;
  el.searchInput.value = "";
  renderFeed();
  if (window.matchMedia("(max-width: 599px)").matches) openMobileSearch();
  el.searchInput.focus();
}

function personColorFor(name) {
  const colors = ["#86a995", "#8a9dc0", "#bf8c9c", "#c1a76f", "#84aeb0", "#a397c4"];
  let hash = 0;
  for (const char of String(name)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length];
}

async function onSaveLink(e) {
  e.preventDefault();
  clearError(el.linkError);
  setInputInvalid(el.urlInput, false);

  const body = {
    url:   el.urlInput.value.trim(),
    title: el.titleInput.value.trim(),
    note:  el.noteInput.value.trim(),
    tags:  tagValues(),
  };

  const editingId = el.editingId.value;
  if (!editingId) body.collectionId = el.linkCollection.value ? Number(el.linkCollection.value) : null;

  if (!body.url && !editingId) {
    setInputInvalid(el.urlInput, true);
    showError(el.linkError, "Paste a URL first.");
    el.urlInput.focus();
    return;
  }

  if (!editingId) {
    const duplicate = session.links.find((link) => canonicalUrlForDuplicate(link.url) === canonicalUrlForDuplicate(body.url));
    if (duplicate) {
      showError(el.linkError, duplicateNotice(duplicate));
      setInputInvalid(el.urlInput, true);
      return;
    }
  }

  const path   = editingId ? `/api/links/${editingId}` : "/api/links";
  const method = editingId ? "PATCH" : "POST";

  // Show fetching hint when no custom title
  if (!editingId && !body.title) {
    setStatus("Fetching website preview…", true);
  }

  await withBusy(el.saveButton, async () => {
    const result = await api(path, { method, body });
    if (result.duplicate) {
      showError(el.linkError, duplicateNotice(result.link));
      setInputInvalid(el.urlInput, true);
      return;
    }
    const previewAfterSave = returnToPreviewId === Number(editingId) ? Number(editingId) : null;
    const newLinkId = !editingId ? result.link?.id : null;
    resetComposer();
    if (newLinkId !== null) {
      activeFilter = "all";
      activeTag = null;
      el.searchInput.value = "";
    }
    await loadLinks();
    if (newLinkId !== null) {
      const newRow = el.linkFeed.querySelector(`[data-id="${newLinkId}"]`);
      newRow?.classList.add("saved-highlight");
      newRow?.scrollIntoView({ behavior: "smooth", block: "center" });
      window.setTimeout(() => newRow?.classList.remove("saved-highlight"), 1600);
      showToast("Saved");
    }
    if (previewAfterSave !== null) {
      returnToPreviewId = null;
      const updated = session.links.find((link) => link.id === previewAfterSave);
      const row = el.linkFeed.querySelector(`[data-id="${previewAfterSave}"]`);
      if (updated && row) openPreview(updated, row);
    }
    clearStatus();
  }, el.linkError);

  clearStatus();
}

function startEdit(link, focusField = "title") {
  el.editingId.value  = link.id;
  el.urlInput.value   = link.url;
  el.titleInput.value = displayTitleFor(link);
  autoFetchedTitle = "";
  el.noteInput.value  = link.note ?? "";
  el.linkCollection.value = link.collectionId ? String(link.collectionId) : "";
  setTagValues(Array.isArray(link.tags) ? link.tags : []);
  el.composerPreview.classList.remove("hidden");
  el.composerDomain.textContent = domainOf(link.url);
  el.composerFavicon.src = link.faviconUrl || faviconFor(link.url);
  el.composerFavicon.classList.remove("hidden");
  el.composerFaviconLetter.textContent = domainOf(link.url).charAt(0).toLocaleUpperCase();
  el.composerFaviconLetter.classList.add("hidden");
  el.composerFavicon.onerror = () => {
    el.composerFavicon.classList.add("hidden");
    el.composerFaviconLetter.classList.remove("hidden");
  };
  el.saveBtnLabel.textContent = "Save changes";
  el.cancelEditButton.classList.remove("hidden");
  expandComposer();
  window.scrollTo({ top: 0, behavior: "smooth" });
  requestAnimationFrame(() => (focusField === "note" ? el.noteInput : focusField === "tags" ? el.tagEntryInput : el.titleInput).focus());
}

function resetComposer() {
  el.linkForm.reset();
  el.editingId.value = "";
  el.saveBtnLabel.textContent = "Save";
  el.cancelEditButton.classList.add("hidden");
  collapseComposer();
  el.composerPreview.classList.add("hidden");
  el.composerPreviewLoading.classList.add("hidden");
  el.tagSuggestions.classList.add("hidden");
  setTagValues([]);
  autoFetchedTitle = "";
  metadataPreviewRevision++;
  clearError(el.linkError);
  setInputInvalid(el.urlInput, false);
}

/* ══════════════════════════════════════════════════════════════════════
   DELETE CONFIRM DIALOG
══════════════════════════════════════════════════════════════════════ */
function showConfirm(message, heading = "Remove this link?") {
  return new Promise((resolve) => {
    el.confirmHeading.textContent = heading;
    el.confirmMsg.textContent = message;
    el.confirmDialog.showModal();
    el.confirmDialog.addEventListener(
      "close",
      () => resolve(el.confirmDialog.returnValue === "confirm"),
      { once: true }
    );
  });
}

/* ══════════════════════════════════════════════════════════════════════
   STATUS + ERROR DISPLAY
══════════════════════════════════════════════════════════════════════ */
function setStatus(msg, fetching = false) {
  el.listStatus.textContent = msg;
  el.listStatus.classList.toggle("is-fetching", fetching);
}

function clearStatus() {
  el.listStatus.textContent = "";
  el.listStatus.classList.remove("is-fetching");
}

function showStatusError(msg) {
  el.listStatus.textContent = msg;
  el.listStatus.classList.remove("is-fetching");
}

/* ══════════════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════════════ */

/** Disable a button and show spinner while async action runs */
async function withBusy(btn, action, errEl) {
  btn.disabled = true;
  btn.classList.add("is-loading");
  try {
    await action();
  } catch (err) {
    if (errEl) showError(errEl, err.message || "Something went wrong.");
  } finally {
    btn.disabled = false;
    btn.classList.remove("is-loading");
  }
}

function showError(errorEl, msg) { errorEl.textContent = msg; }
function clearError(errorEl)     { errorEl.textContent = ""; }

function setInputInvalid(input, invalid) {
  if (invalid) {
    input.setAttribute("aria-invalid", "true");
  } else {
    input.removeAttribute("aria-invalid");
  }
}

/* ── API ──────────────────────────────────────────────────────────────── */
async function api(path, opts = {}) {
  const headers = { "content-type": "application/json", ...(opts.headers ?? {}) };

  if (opts.includeAuth !== false) {
    headers["x-partner-name"] = session.name;
    headers["x-couple-code"]  = session.code;
  }

  const res = await fetch(path, {
    method:  opts.method ?? "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(payload.error ?? "Request failed.");
    error.status = res.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

/* ── Date helpers ─────────────────────────────────────────────────────── */
function isoToDate(value) {
  // Postgres may return without trailing Z
  return new Date(value.endsWith("Z") ? value : value + "Z");
}

function isToday(value) {
  const d = isoToDate(value);
  const now = new Date();
  return sameDay(d, now);
}

function toDayKey(value) {
  const d = isoToDate(value);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function toDayLabel(value) {
  const d = isoToDate(value);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (sameDay(d, today))     return "TODAY";
  if (sameDay(d, yesterday)) return "YESTERDAY";

  // Within this calendar year: "Wednesday, October 8"
  // Older: "October 8, 2024"
  const sameYear = d.getFullYear() === today.getFullYear();
  return new Intl.DateTimeFormat(undefined, {
    weekday: sameYear ? "short" : undefined,
    month:   "short",
    day:     "numeric",
    year:    sameYear ? undefined : "numeric",
  }).format(d).toLocaleUpperCase();
}

function formatTime(value) {
  const d = isoToDate(value);
  return new Intl.DateTimeFormat(undefined, {
    hour:   "numeric",
    minute: "2-digit",
  }).format(d);
}

function formatShortDate(value) {
  if (!value) return "today";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(isoToDate(value));
}

function duplicateNotice(link) {
  const sender = link?.saverName || "someone";
  return `Already shared by ${sender} on ${formatShortDate(link?.createdAt)}`;
}

function sameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth()    === b.getMonth()    &&
    a.getDate()     === b.getDate()
  );
}

/* ── URL helper ───────────────────────────────────────────────────────── */
function domainOf(url) {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function canonicalUrlForDuplicate(value) {
  try {
    const url = new URL(value);
    url.hash = "";
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || ["fbclid", "gclid", "mc_cid", "mc_eid"].includes(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString().replace(/\/$/, "");
  } catch {
    return value.trim().toLowerCase();
  }
}
