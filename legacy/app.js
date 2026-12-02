/* ------------------------------------------------------------------ */
/*  assess(values, occupancy, advertisedLand)                          */
/*                                                                     */
/*  values       – ['land', 'airfare', 'visa']  (confirmed amounts)   */
/*  occupancy    – 'solo' | 'twin'  (default 'solo')                  */
/*  advertisedLand – string from operator quote (ignored for totals)   */
/*                                                                     */
/*  Returns { missing, total, staleLand }                             */
/*    staleLand is true when occupancy is 'twin' and the land field   */
/*    is blank, so the caller knows a confirmed solo rate is needed.  */
/* ------------------------------------------------------------------ */
const components = ['Solo land rate', 'Return airfare', 'Visa fee'];

function assess(values, occupancy, advertisedLand) {
  occupancy = occupancy || 'solo';
  const missing = [];
  let total = 0;
  let staleLand = false;

  values.forEach((raw, i) => {
    const trimmed = (raw || '').trim();
    if (!/^\d{1,8}$/.test(trimmed)) {
      missing.push(components[i]);
      if (i === 0 && occupancy === 'twin') staleLand = true;
    } else {
      total += Number(trimmed);
    }
  });

  return { missing, total: missing.length ? null : total, staleLand };
}

if (typeof module !== 'undefined') module.exports = { assess, components };

/* ================================================================== */
/*  Browser UI                                                         */
/* ================================================================== */
if (typeof document !== 'undefined') {

  /* ---- offer data model ------------------------------------------ */
  const offers = [
    {
      name:           'Lantern Trail',
      source:         '₹52,000 per person sharing a twin room. Flights extra. Visa fee ₹2,500.',
      occupancy:      'twin',
      advertisedLand: '52000',
      values:         ['', '', '2500']
    },
    {
      name:           'Moonlit Kansai',
      source:         '₹99,000 for one traveller, including flights. Visa fee ₹2,500 extra.',
      occupancy:      'solo',
      advertisedLand: '99000',
      values:         ['99000', '0', '2500']
    }
  ];

  /* ---- helpers ---------------------------------------------------- */
  const money = n => '₹' + n.toLocaleString('en-IN');

  /* Safely set text without XSS risk */
  function setText(el, str) {
    el.textContent = String(str == null ? '' : str);
  }

  /* ================================================================ */
  /*  buildCard(offerIndex) → <article>                               */
  /* ================================================================ */
  function buildCard(i) {
    const offer = offers[i];

    const card = document.createElement('article');
    card.dataset.offerIndex = i;

    /* header row */
    const header = document.createElement('div');
    header.className = 'card-header';

    const h2 = document.createElement('h2');
    setText(h2, offer.name);

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'edit-offer-btn';
    setText(editBtn, 'Edit offer');
    editBtn.setAttribute('aria-label', 'Edit offer details for ' + offer.name);

    header.append(h2, editBtn);

    const small = document.createElement('small');
    setText(small, 'Sample operator quote');

    const bq = document.createElement('blockquote');
    setText(bq, offer.source);

    /* occupancy badge */
    const badge = document.createElement('span');
    badge.className = 'occupancy-badge';
    updateBadge(badge, offer.occupancy);

    /* confirmed-amount inputs */
    const fieldsDiv = document.createElement('div');
    components.forEach((title, j) => {
      const label = document.createElement('label');
      setText(label, title);
      const input = document.createElement('input');
      input.inputMode = 'numeric';
      input.placeholder = 'Unknown';
      input.value = offer.values[j];
      input.setAttribute('aria-label', title + ' for ' + offer.name);
      label.append(input);
      fieldsDiv.append(label);
    });

    const output = document.createElement('output');
    output.setAttribute('aria-live', 'polite');

    /* enquiry panel */
    const draftBtn = document.createElement('button');
    draftBtn.type = 'button';
    setText(draftBtn, 'Draft enquiry');

    const panel = document.createElement('section');
    panel.hidden = true;

    const area = document.createElement('textarea');
    area.readOnly = true;
    area.setAttribute('aria-label', 'Operator enquiry');

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    setText(copyBtn, 'Copy enquiry');

    panel.append(area, copyBtn);

    card.append(header, small, bq, badge, fieldsDiv, output, draftBtn, panel);

    /* ---- draft enquiry toggle ------------------------------------ */
    draftBtn.onclick = () => { panel.hidden = !panel.hidden; };

    /* ---- copy enquiry ------------------------------------------- */
    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(area.value);
        setText(copyBtn, 'Copied');
      } catch {
        area.focus(); area.select();
        setText(copyBtn, 'Press ⌘C or Ctrl+C');
      }
    };

    /* ---- edit button opens the dialog ---------------------------- */
    editBtn.onclick = () => openEditDialog(i, card);

    document.querySelector('.cards').append(card);
    card.addEventListener('input', refreshAll);
    return card;
  }

  function updateBadge(badge, occupancy) {
    setText(badge, occupancy === 'twin' ? '2 sharing (twin)' : '1 traveller (solo)');
    badge.dataset.occupancy = occupancy;
  }

  /* ================================================================ */
  /*  Edit dialog                                                     */
  /* ================================================================ */
  let dialogCard = null;   /* which card index is being edited */
  let previousFocus = null;

  function openEditDialog(i, card) {
    previousFocus = document.activeElement;
    dialogCard = i;

    const offer = offers[i];
    const dlg   = document.getElementById('edit-dialog');

    /* populate fields */
    document.getElementById('edit-name').value         = offer.name;
    document.getElementById('edit-source').value       = offer.source;
    document.getElementById('edit-adv-land').value     = offer.advertisedLand;
    document.querySelector(
      '#edit-dialog input[name="occupancy"][value="' + offer.occupancy + '"]'
    ).checked = true;

    dlg.removeAttribute('hidden');
    dlg.setAttribute('aria-hidden', 'false');
    document.getElementById('edit-name').focus();
    document.addEventListener('keydown', dialogKeyHandler);
  }

  function closeEditDialog() {
    const dlg = document.getElementById('edit-dialog');
    dlg.setAttribute('hidden', '');
    dlg.setAttribute('aria-hidden', 'true');
    document.removeEventListener('keydown', dialogKeyHandler);
    if (previousFocus) previousFocus.focus();
    dialogCard = null;
  }

  function dialogKeyHandler(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeEditDialog(); }
    if (e.key === 'Tab')     trapFocus(e);
  }

  function trapFocus(e) {
    const dlg       = document.getElementById('edit-dialog');
    const focusable = [...dlg.querySelectorAll(
      'input, textarea, button, select, [tabindex]:not([tabindex="-1"])'
    )].filter(el => !el.disabled && !el.closest('[hidden]'));
    if (!focusable.length) return;
    const first = focusable[0];
    const last  = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }

  function saveEditDialog() {
    const i      = dialogCard;
    const offer  = offers[i];
    const card   = document.querySelector('[data-offer-index="' + i + '"]');

    const newName      = document.getElementById('edit-name').value.trim();
    const newSource    = document.getElementById('edit-source').value.trim();
    const newAdvLand   = document.getElementById('edit-adv-land').value.trim();
    const newOccupancy = document.querySelector(
      '#edit-dialog input[name="occupancy"]:checked'
    ).value;

    const rateChanged = newOccupancy !== offer.occupancy || newAdvLand !== offer.advertisedLand;

    /* update model */
    offer.name           = newName   || offer.name;
    offer.source         = newSource || offer.source;
    offer.advertisedLand = newAdvLand;
    offer.occupancy      = newOccupancy;

    /*
     * Occupancy switching invalidation:
     * If the user switched occupancy (in either direction), clear the
     * confirmed land field so a stale twin or previous solo rate is
     * never silently carried over.
     */
    if (rateChanged) {
      offer.values[0] = newOccupancy === 'solo' ? newAdvLand : '';
    }

    /* update card DOM with textContent only (XSS safe) */
    setText(card.querySelector('h2'),          offer.name);
    setText(card.querySelector('blockquote'),  offer.source);
    setText(card.querySelector('.edit-offer-btn'),
            'Edit offer');
    card.querySelector('.edit-offer-btn').setAttribute(
      'aria-label', 'Edit offer details for ' + offer.name
    );
    updateBadge(card.querySelector('.occupancy-badge'), offer.occupancy);

    /* sync the land input to the (possibly cleared) value */
    const inputs = [...card.querySelectorAll('input')];
    inputs[0].value = offer.values[0];

    closeEditDialog();
    refreshAll();
  }

  /* ================================================================ */
  /*  refreshAll – recalculate all cards and summary                  */
  /* ================================================================ */
  const cards = [];

  function refreshAll() {
    const results = cards.map((card, i) => {
      const offer  = offers[i];
      const inputs = [...card.querySelectorAll('input')];

      /* keep values array in sync with what the user typed */
      inputs.forEach((inp, j) => { offer.values[j] = inp.value; });

      const result  = assess(offer.values, offer.occupancy, offer.advertisedLand);
      const output  = card.querySelector('output');
      const panel   = card.querySelector('section');
      const area    = card.querySelector('textarea');

      output.replaceChildren();
      if (result.missing.length) {
        const ghost = document.createElement('span');
        ghost.className = 'ghost';
        ghost.setAttribute('aria-hidden', 'true');
        const msg = document.createTextNode(
          'Total pending · ' + result.missing.join(' + ')
        );
        output.append(ghost, msg);
      } else {
        setText(output, 'Solo total · ' + money(result.total));
      }

      /* draft button */
      const draftButton = card.querySelector('.draft-enquiry-btn');
      draftButton.hidden = !result.missing.length;
      if (!result.missing.length) panel.hidden = true;

      /* enquiry text – built from safe strings, joined by textContent rules */
      const missLabel = result.missing.join(', ');
      area.value =
        'Hi, I\u2019m travelling solo from Chennai. For ' +
        offer.name +
        ', could you confirm the following amounts for one traveller in INR? ' +
        missLabel +
        '. Thank you!';

      setText(panel.querySelector('button'), 'Copy enquiry');

      return result;
    });

    /* ranking */
    const [a, b]   = results.map(r => r.total);
    const summary  = document.querySelector('.summary');
    if (a === null || b === null) {
      setText(summary,
        'The cheaper offer is still unknown. Confirm the missing amounts to compare.');
    } else if (a === b) {
      setText(summary, 'Both offers cost the same for one traveller.');
    } else {
      const cheaper = a < b ? offers[0].name : offers[1].name;
      setText(summary,
        cheaper + ' costs ' + money(Math.abs(a - b)) + ' less for one traveller.');
    }
  }

  /* ================================================================ */
  /*  Build the edit dialog (injected once into the DOM)             */
  /* ================================================================ */
  function buildEditDialog() {
    const dlg = document.createElement('div');
    dlg.id = 'edit-dialog';
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-labelledby', 'edit-dialog-title');
    dlg.setAttribute('aria-hidden', 'true');
    dlg.setAttribute('hidden', '');

    dlg.innerHTML = [
      '<div class="dialog-inner">',
        '<h2 id="edit-dialog-title">Edit offer details</h2>',

        '<label for="edit-name">Offer name</label>',
        '<input id="edit-name" type="text" autocomplete="off">',

        '<label for="edit-source">Original quote text</label>',
        '<textarea id="edit-source" rows="3"></textarea>',

        '<label for="edit-adv-land">Advertised land amount (₹, digits only)</label>',
        '<input id="edit-adv-land" type="text" inputmode="numeric" autocomplete="off">',

        '<fieldset>',
          '<legend>Occupancy advertised</legend>',
          '<label class="radio-label">',
            '<input type="radio" name="occupancy" value="solo"> Solo (1 traveller)',
          '</label>',
          '<label class="radio-label">',
            '<input type="radio" name="occupancy" value="twin"> Twin sharing (2 travellers)',
          '</label>',
        '</fieldset>',

        '<div class="dialog-actions">',
          '<button type="button" id="edit-save-btn">Save changes</button>',
          '<button type="button" id="edit-cancel-btn">Cancel</button>',
        '</div>',
      '</div>'
    ].join('');

    document.body.append(dlg);

    document.getElementById('edit-save-btn').onclick   = saveEditDialog;
    document.getElementById('edit-cancel-btn').onclick = closeEditDialog;

    /* clicking the backdrop closes the dialog */
    dlg.addEventListener('click', e => {
      if (e.target === dlg) closeEditDialog();
    });
  }

  /* ================================================================ */
  /*  Init                                                            */
  /* ================================================================ */
  buildEditDialog();

  offers.forEach((_, i) => {
    const card = buildCard(i);
    /* re-query after append so .draft-enquiry-btn exists */
    /* we need to stamp the draft button class */
    const btns = [...card.querySelectorAll('button')];
    /* btns[0]=edit, btns[1]=draft, btns[2]=copy */
    btns[1].classList.add('draft-enquiry-btn');
    cards.push(card);
  });

  refreshAll();
}
