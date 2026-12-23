/**
 * Workshop backoffice: login, list workshops, write one in Markdown, price it.
 *
 * Login posts to /api/admin/ because that handler owns the session cookie; the
 * workshop endpoint only verifies it. One password, every screen.
 */
(function () {
  var loginForm = document.getElementById('admin-login');
  var loginMessage = document.getElementById('admin-login-message');
  var board = document.getElementById('admin-board');
  var boardMessage = document.getElementById('admin-board-message');
  var listView = document.getElementById('admin-list-view');
  var listEl = document.getElementById('admin-list');
  var statsEl = document.getElementById('admin-stats');
  var newBtn = document.getElementById('admin-new');
  var saveSpotsBtn = document.getElementById('admin-save');
  var logoutBtn = document.getElementById('admin-logout');
  var typeChooser = document.getElementById('admin-type-chooser');
  var typeChooserList = document.getElementById('admin-type-chooser-list');
  var typeChooserMessage = document.getElementById('admin-type-chooser-message');
  var typeBlankBtn = document.getElementById('admin-type-blank');
  var typeCancelBtn = document.getElementById('admin-type-cancel');
  var typeBanner = document.getElementById('admin-type-banner');
  var typeBannerLabel = document.getElementById('admin-type-banner-label');
  var editor = document.getElementById('admin-editor');
  var editorTitle = document.getElementById('admin-editor-title');
  var editorMessage = document.getElementById('admin-editor-message');
  var editorCancel = document.getElementById('admin-editor-cancel');
  var editorDelete = document.getElementById('admin-editor-delete');
  var saveBtn = document.getElementById('workshop-save');
  var slugInput = document.getElementById('workshop-slug');
  var slugHint = document.getElementById('workshop-slug-hint');
  var titleInput = document.getElementById('workshop-title');
  var subtitleInput = document.getElementById('workshop-subtitle');
  var locationInput = document.getElementById('workshop-location');
  var categorySelect = document.getElementById('workshop-category');
  var dateInput = document.getElementById('workshop-date');
  var filterMonthsGroup = document.getElementById('workshop-filter-months-group');
  var filterMonthsAllBtn = document.getElementById('workshop-filter-months-all');
  var filterMonthsClearBtn = document.getElementById('workshop-filter-months-clear');
  var imageInput = document.getElementById('workshop-image');
  var imagePick = document.getElementById('workshop-image-pick');
  var imageFile = document.getElementById('workshop-image-file');
  var bodyInput = document.getElementById('workshop-body');
  var bodyImagePick = document.getElementById('workshop-body-image-pick');
  var bodyImageFile = document.getElementById('workshop-body-image-file');
  var linkPick = document.getElementById('workshop-link-pick');
  var linkBox = document.getElementById('workshop-linkbox');
  var linkTextInput = document.getElementById('workshop-link-text');
  var linkUrlInput = document.getElementById('workshop-link-url');
  var linkResults = document.getElementById('workshop-link-results');
  var linkInsert = document.getElementById('workshop-link-insert');
  var linkCancel = document.getElementById('workshop-link-cancel');
  var pricePerSelect = document.getElementById('workshop-price-per');
  var priceInput = document.getElementById('workshop-price');
  var spotsInput = document.getElementById('workshop-spots');
  var spotsGroup = document.getElementById('workshop-spots-group');
  var formUrlInput = document.getElementById('workshop-form-url');
  var packsGroup = document.getElementById('workshop-packs-group');
  var packsEl = document.getElementById('workshop-packs');
  var addPackBtn = document.getElementById('workshop-add-pack');
  var fullInput = document.getElementById('workshop-registration-full');
  var lastPlacesInput = document.getElementById('workshop-last-places');
  var notOpenInput = document.getElementById('workshop-registration-not-open');
  var hideInput = document.getElementById('workshop-hide');
  var previewCard = document.getElementById('workshop-preview-card');
  var previewPage = document.getElementById('workshop-preview-page');
  var historyEl = document.getElementById('workshop-history');
  var undoBtn = document.getElementById('workshop-undo');
  var redoBtn = document.getElementById('workshop-redo');
  if (!loginForm || !board || !editor || !packsEl) return;

  var MAX_PACKS = 6;

  var workshops = [];
  var original = {};
  var originalOrder = '';
  var reorder = null;
  var current = null;
  var previewTimer;
  var saveHint = '';
  /* When set, changing the date re-fills subtitle/body/slug from this template. */
  var activeTemplateId = null;
  var lastTemplateTokens = null;

  /* Committed path -> the data URL the browser already has. An image is only
     served from /images/... after the next site build, so until then the
     preview would show a broken image of something just uploaded. */
  var localPreviews = {};

  function escapeHtml(value) {
    var holder = document.createElement('div');
    holder.textContent = value == null ? '' : String(value);
    return holder.innerHTML;
  }

  function show(el, text, type) {
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = text;
    el.className = 'admin-message admin-message--' + (type || 'info');
  }

  function errorText(code) {
    var messages = {
      unauthorized: 'צריך להתחבר',
      no_write_target: 'חסרה הגדרת GITHUB_TOKEN — אי אפשר לשמור סדנאות',
      not_found: 'הסדנה לא נמצאה',
      slug_taken: 'כבר יש סדנה עם המזהה הזה',
      slug_invalid: 'מזהה לא תקין (באנגלית, אותיות קטנות ומקפים)',
      title_required: 'צריך שם לסדנה',
      date_required: 'צריך תאריך ושעה',
      price_invalid: 'מחיר לא תקין',
      spots_invalid: 'מספר מקומות לא תקין (0–99999)',
      image_invalid: 'נתיב התמונה חייב להתחיל ב-/images/',
      form_url_invalid: 'קישור ההרשמה חייב להתחיל ב-http',
      pack_name_required: 'לכל חבילה צריך שם',
      pack_price_invalid: 'מחיר החבילה חייב להיות מספר שלם גדול מ-0',
      pack_places_invalid: 'מספר המקומות בחבילה חייב להיות 1 או יותר',
      packs_need_per_participant: 'חבילות אפשריות רק כשגובים מחיר למשתתפת',
      too_many_packs: 'אפשר עד ' + MAX_PACKS + ' חבילות',
      category_invalid: 'קטגוריה לא מוכרת',
      filter_months_invalid: 'חודש סינון לא תקין',
      invalid_request: 'הבקשה לא תקינה'
    };
    return messages[code] || '';
  }

  function request(url, method, body) {
    var opts = { method: method, credentials: 'same-origin', cache: 'no-store', headers: {} };
    if (body) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }

    return fetch(url, opts).then(function (res) {
      return res.text().then(function (text) {
        var data = {};
        if (text) {
          try {
            data = JSON.parse(text);
          } catch (e) {
            data = {};
          }
        }
        if (!res.ok) {
          var error = new Error(data.error || errorText(data.code) || 'שגיאה');
          error.field = data.field || null;
          error.status = res.status;
          throw error;
        }
        return data;
      });
    });
  }

  function api(method, body) {
    return request('/api/admin-workshops', method, body);
  }

  /* ------------------------------------------------------------------ images

     Shrunk in the browser before upload: the request travels as base64 inside
     a JSON body, and the file ends up committed to the repository, so sending
     a 6MB phone photo through untouched helps nobody. */
  function readImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type)) {
        reject(new Error('רק jpg, png, webp או gif'));
        return;
      }

      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('לא הצלחנו לקרוא את הקובץ')); };
      reader.onload = function () {
        var dataUrl = String(reader.result || '');

        function finish(data, mime, filename) {
          if (data.length > 3400000) {
            reject(new Error('תמונה גדולה מדי (עד 2.5MB אחרי דחיסה)'));
            return;
          }
          resolve({ filename: filename, mime: mime, data: data });
        }

        // Animated GIFs and already-small files go as they are; re-encoding a
        // GIF through a canvas would keep only its first frame.
        if (file.type === 'image/gif' || file.size < 900000) {
          finish(dataUrl, file.type, file.name);
          return;
        }

        var img = new Image();
        img.onerror = function () { reject(new Error('לא הצלחנו לעבד את התמונה')); };
        img.onload = function () {
          var max = 1600;
          var w = img.width;
          var h = img.height;
          if (w > max || h > max) {
            var scale = Math.min(max / w, max / h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }

          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          // Transparent PNGs would otherwise go black once flattened to JPEG.
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          var qualities = [0.82, 0.7, 0.55, 0.4];
          var compressed = '';
          for (var i = 0; i < qualities.length; i++) {
            compressed = canvas.toDataURL('image/jpeg', qualities[i]);
            if (compressed.length <= 3400000) break;
          }

          finish(compressed, 'image/jpeg', String(file.name || 'image').replace(/\.[^.]+$/, '.jpg'));
        };
        img.src = dataUrl;
      };

      reader.readAsDataURL(file);
    });
  }

  function uploadImage(file) {
    return readImage(file).then(function (payload) {
      return api('POST', { action: 'upload', file: payload }).then(function (data) {
        localPreviews[data.url] = payload.data;
        return data.url;
      });
    });
  }

  function previewSrc(url) {
    return localPreviews[url] || url;
  }

  function handlePicked(input, onUploaded) {
    var file = input.files && input.files[0];
    if (!file) return;

    show(editorMessage, 'מעלה תמונה...', 'info');

    uploadImage(file)
      .then(function (url) {
        onUploaded(url);
        updatePreview();
        show(editorMessage, 'התמונה הועלתה.', 'ok');
      })
      .catch(function (error) {
        show(editorMessage, error.message, 'error');
      })
      .then(function () {
        // Cleared so picking the same file again still fires a change event.
        input.value = '';
      });
  }

  /** Drops text where the caret is rather than at the end of the page. */
  function insertAtCaret(textarea, snippet) {
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;

    if (typeof start !== 'number') {
      textarea.value += snippet;
    } else {
      textarea.value = textarea.value.slice(0, start) + snippet + textarea.value.slice(end);
      textarea.selectionStart = textarea.selectionEnd = start + snippet.length;
    }

    textarea.focus();
  }

  /* ------------------------------------------------------------------- links

     Suggestions come from a JSON block the site build writes into this page,
     so they are whatever is actually published. Something added since the last
     deploy will not be listed yet; pasting its address still works. */
  var linkIndex = (function () {
    var el = document.getElementById('admin-link-index');
    if (!el) return [];

    try {
      return JSON.parse(el.textContent) || [];
    } catch (error) {
      return [];
    }
  })();

  var linkMatches = [];
  var linkActive = -1;

  function searchLinks(query) {
    var needle = String(query || '').trim().toLowerCase();
    if (!needle) return linkIndex.slice(0, 8);

    var starts = [];
    var contains = [];

    linkIndex.forEach(function (entry) {
      var title = String(entry.title || '').toLowerCase();
      var url = String(entry.url || '').toLowerCase();
      var at = title.indexOf(needle);

      if (at === 0) starts.push(entry);
      else if (at > 0 || url.indexOf(needle) >= 0) contains.push(entry);
    });

    return starts.concat(contains).slice(0, 8);
  }

  function renderLinkResults() {
    if (!linkMatches.length) {
      linkResults.hidden = true;
      linkResults.innerHTML = '';
      return;
    }

    linkResults.innerHTML = linkMatches.map(function (entry, index) {
      return (
        '<li><button type="button" class="admin-linkbox__result' +
        (index === linkActive ? ' is-active' : '') +
        '" data-link-index="' + index + '">' +
        '<span class="admin-linkbox__result-title">' + escapeHtml(entry.title) + '</span>' +
        '<span class="admin-linkbox__result-kind">' + escapeHtml(entry.kind) + '</span>' +
        '<span class="admin-linkbox__result-url" dir="ltr">' + escapeHtml(entry.url) + '</span>' +
        '</button></li>'
      );
    }).join('');

    linkResults.hidden = false;
  }

  function chooseLink(entry) {
    linkUrlInput.value = entry.url;
    if (!linkTextInput.value.trim()) linkTextInput.value = entry.title;

    linkMatches = [];
    linkActive = -1;
    renderLinkResults();
    linkTextInput.focus();
  }

  function openLinkBox() {
    var selected = bodyInput.value.slice(bodyInput.selectionStart, bodyInput.selectionEnd).trim();

    linkTextInput.value = selected;
    linkUrlInput.value = '';
    linkMatches = searchLinks('');
    linkActive = -1;
    renderLinkResults();

    linkBox.hidden = false;
    (selected ? linkUrlInput : linkTextInput).focus();
  }

  function closeLinkBox() {
    linkBox.hidden = true;
    linkMatches = [];
    linkActive = -1;
    renderLinkResults();
    bodyInput.focus();
  }

  function insertLink() {
    var url = linkUrlInput.value.trim();
    if (!url) {
      show(editorMessage, 'צריך לבחור עמוד או להדביק כתובת', 'error');
      return;
    }

    var text = linkTextInput.value.trim() || url;

    // insertAtCaret writes over the selection, so a link built around selected
    // words replaces them rather than writing them out twice.
    insertAtCaret(bodyInput, '[' + text + '](' + url + ')');

    closeLinkBox();
    updatePreview();
    record('הוספת קישור', '');
  }

  /* ---------------------------------------------------------------- markdown

     Covers the subset documented under the editor. The page itself is rendered
     by kramdown at build time, so this is a preview, not the source of truth. */
  function renderMarkdown(source) {
    var lines = String(source || '').split(/\r?\n/);
    var html = '';
    var paragraph = [];
    var listItems = [];

    function inline(text) {
      return escapeHtml(text)
        .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, function (match, alt, url) {
          return '<img src="' + escapeHtml(previewSrc(url)) + '" alt="' + alt + '">';
        })
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');
    }

    function flushParagraph() {
      if (!paragraph.length) return;
      // Kramdown turns two trailing spaces into a line break, and the workshop
      // pages use that for their location / date / price block.
      html += '<p>' + paragraph.map(inline).join('<br>') + '</p>';
      paragraph = [];
    }

    function flushList() {
      if (!listItems.length) return;
      html += '<ul>' + listItems.map(function (item) {
        return '<li>' + inline(item) + '</li>';
      }).join('') + '</ul>';
      listItems = [];
    }

    lines.forEach(function (line) {
      var heading = /^(#{1,4})\s+(.*)$/.exec(line);
      var bullet = /^\s*[-*]\s+(.*)$/.exec(line);

      if (heading) {
        flushParagraph();
        flushList();
        var level = heading[1].length;
        html += '<h' + level + '>' + inline(heading[2]) + '</h' + level + '>';
        return;
      }

      if (bullet) {
        flushParagraph();
        listItems.push(bullet[1]);
        return;
      }

      if (!line.trim()) {
        flushParagraph();
        flushList();
        return;
      }

      flushList();
      paragraph.push(line.trim());
    });

    flushParagraph();
    flushList();
    return html;
  }

  /* -------------------------------------------------------------------- date */

  function dateParts(value) {
    var match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(String(value || '').trim());
    if (!match) return null;
    return {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
      hour: Number(match[4] || 0),
      minute: Number(match[5] || 0)
    };
  }

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  /** What the datetime-local field shows, from whatever the page stores. */
  function toLocalInput(value) {
    var parts = dateParts(value);
    if (!parts) return '';
    return parts.year + '-' + pad(parts.month) + '-' + pad(parts.day) + 'T' + pad(parts.hour) + ':' + pad(parts.minute);
  }

  function formatDate(value) {
    var parts = dateParts(value);
    if (!parts) return '';

    var date = new Date(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    try {
      return new Intl.DateTimeFormat('he-IL', {
        day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
      }).format(date);
    } catch (e) {
      return date.toLocaleString();
    }
  }

  /* -------------------------------------------------------------- templates

     Five recurring workshop shapes. Choosing one fills title, body, price and
     category; the admin then mainly sets date and image. Tokens in subtitle /
     body are filled from the date field. */

  var MONTHS_HE = [
    '', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
    'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'
  ];
  var WEEKDAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

  var WORKSHOP_TEMPLATES = [
    {
      id: 'mothers-embroidery',
      label: 'אמהות רוקמות',
      blurb: 'קורס רקמה לאמהות בחל״ד — ארבעה מפגשים',
      slugPrefix: 'mothers',
      defaultTime: '10:00',
      meetingCount: 4,
      title: 'רקמה לאימהות בחופשת לידה',
      subtitle: 'ימי {{WEEKDAY}} החל מה{{DAY}} ב{{MONTH_HE}}',
      category: 'mothers',
      cart_price: 1090,
      price_per: 'participant',
      spots: 8,
      packs: [],
      filter_months: [],
      location: 'אייזנברג, רחובות',
      body:
        '## פרטי הסדנה אמהות רוקמות\n\n' +
        '**תאריך פתיחה:** {{DATE_DMY}}  \n' +
        '**תאריכי המפגשים:** {{MEETINGS}}  \n' +
        '**מיקום:** אייזנברג, רחובות  \n' +
        '**שעה:** 10:00-12:30  \n' +
        '**מספר משתתפות:** עד 8\n\n' +
        '### מה נלמד בסדנה?\n\n' +
        '- יסודות הרקמה.\n' +
        '- טכניקות מתקדמות.\n' +
        '- יצירת סוגי תכים שונים על הבד.\n\n' +
        '### למי הסדנה מתאימה?\n\n' +
        'הסדנה מתאימה לכל מי שמחפשת חווייה עבור עצמה. הכוללת יצירת רקמה, ארוחת בוקר מפנקת ושיחות שקטות בין תינוק לתינוק.\n\n' +
        'כל החומרים כלולים, ואין צורך בניסיון קודם – את רק מביאה את עצמך ואת התינוק 💕\n\n' +
        '### מה תקבלו בסדנה?\n\n' +
        '- ערכת רקמה אישית הכוללת חוטים, מחט ובד.\n' +
        '- ארוחת בוקר מפנקת מעשה ידיי.\n' +
        '- קבוצת וואטספ אינטימית למשתתפות הסדנא, בה נתייעץ ונשוויץ.\n' +
        '- קבוצת אימהות חמה ומכילה עם מקום לקטנטנים.\n'
    },
    {
      id: 'mothers-pamper',
      label: 'בוקר פינוק לאמהות',
      blurb: 'מפגש בוקר לאמהות בחל״ד — אפשר להוסיף אורחת',
      slugPrefix: 'mothers',
      defaultTime: '10:00',
      title: 'בוקר פינוק לאמהות',
      subtitle: 'ב{{DATE_DM}}',
      category: 'mothers',
      cart_price: 330,
      price_per: 'participant',
      spots: 8,
      packs: [
        { id: 'one', name: 'משתתפת אחת', price: 330, places: 1 },
        { id: 'pair', name: 'שתי משתתפות ביחד', price: 600, places: 2 }
      ],
      filter_months: [],
      location: 'אייזנברג, רחובות',
      body:
        '# בואי לקחת אוויר!\n\n' +
        '**תאריך המפגש:** {{DATE_DMY}}  \n' +
        '**מיקום:** אייזנברג, רחובות  \n' +
        '**שעה:** 10:00-12:30  \n' +
        '**מחיר:** 330 ש"ח למשתתפת \\ 600 ש"ח לנרשמות ביחד  \n' +
        '**מספר משתתפות:** עד 10\n\n' +
        '### מה מחכה לי כשאגיע?\n\n' +
        '- ארוחת בוקר מפנקת של מלכות, מעשה ידיי.\n' +
        '- קבוצת אימהות חמה ומכילה עם מקום לקטנטנים.\n' +
        '- קבוצת וואטספ אינטימית למשתתפות המפגש, בה נתייעץ ונוכל להמשיך לדסקס.\n\n' +
        '### למי הסדנה מתאימה?\n\n' +
        '- לכל מי שצריכה שיפנקו אותה💕\n' +
        '- לכל מי שרוצה לפגוש עוד אמהות בחל״ד💕\n' +
        '- עם תינוקות עד גיל זחילה כולל.\n'
    },
    {
      id: 'one-time-embroidery',
      label: 'סדנת רקמה חד פעמית',
      blurb: 'סדנת רקמה חד־פעמית בסטודיו — לכל הרמות',
      slugPrefix: 'rehovot',
      defaultTime: '09:00',
      title: 'סדנת רקמה של שישי בבוקר',
      subtitle: 'ב{{DATE_DM}} ברחובות',
      category: 'all-levels',
      cart_price: 330,
      price_per: 'participant',
      spots: 8,
      packs: [],
      filter_months: [],
      location: 'אייזנברג, רחובות',
      body:
        '## פרטי סדנת רקמה ברחובות\n' +
        'דמיינו שהגעתן ליום חופש המושלם שלכן - כיבוד טרי, קפה משובח ותחביב חדש לנפש!\n' +
        'וזהו, זה לא דמיון, זו המציאות אצלי בסדנה :)\n\n' +
        '**מיקום:** אייזנברג, רחובות  \n' +
        '**תאריך:** {{DATE_DMY}}  \n' +
        '**שעה:** 09:00-12:00  \n' +
        '**מחיר:** 330 ש"ח למשתתף  \n' +
        '**מספר משתתפות:** עד 8\n\n' +
        '### מה נלמד בסדנה?\n\n' +
        '- יסודות הרקמה.\n' +
        '- תכים בעזרתם נייצר תנועות ומרקמים על הבד.\n' +
        '- כלים ליצירת רקמה ייחודית.\n' +
        '- שימוש במדבקות ובטושים לרקמה.\n\n' +
        '### למי הסדנה מתאימה?\n\n' +
        'הסדנה מתאימה לכל הרמות, החל ממתחילים ועד למתקדמים. אין צורך בניסיון קודם ברקמה.\n\n' +
        '### מה תקבלו בסדנה?\n\n' +
        '- חישוק עץ, בד פשתן, מחט נוחה למתחילים ושפע חוטי dmc.\n' +
        '- קפה משובח, תה ירוק ומאפים טריים מעשה ידיי.\n' +
        '- קבוצת וואטספ קטנה וייחודית לסדנה, להמשך שאלות ותמיכה בתהליך הרקמה.\n' +
        '- כלי נהדר להפגת המתח!\n'
    },
    {
      id: 'guest-workshop',
      label: 'סדנת אורח',
      blurb: 'סדנה בהנחיית מורה אורחת — עדכני שם ותוכן',
      slugPrefix: 'guest',
      defaultTime: '09:00',
      title: 'סדנה עם מורה אורחת',
      subtitle: '{{DATE_DM}} עם [שם האורחת]',
      category: 'beginners',
      cart_price: 330,
      price_per: 'participant',
      spots: 8,
      packs: [
        { id: 'one', name: 'משתתפת אחת', price: 330, places: 1 },
        { id: 'pair', name: 'שתי משתתפות ביחד', price: 600, places: 2 }
      ],
      filter_months: [],
      location: 'אייזנברג, רחובות',
      body:
        '## הנה לכן פרטים על הסדנה בהנחיית [שם האורחת]\n' +
        'בפעם הראשונה בסלוני, סדנה עם מורה אורחת שתיקח אותנו לעולם שלה.\n\n' +
        '**מיקום:** אייזנברג, רחובות  \n' +
        '**תאריך:** {{DATE_DMY}}  \n' +
        '**שעה:** 09:00-12:00  \n' +
        '**מחיר:** 330 ש"ח למשתתפת \\ 600 ש"ח לנרשמות ביחד  \n' +
        '**מספר משתתפות:** עד 8\n\n' +
        '### מה נלמד בסדנה?\n\n' +
        '- [נושא 1]\n' +
        '- [נושא 2]\n' +
        '- [נושא 3]\n\n' +
        '### למי הסדנה מתאימה?\n\n' +
        'למי שרוצה להתנסות בפעם הראשונה, וגם למי שכבר ניסתה קצת ורוצה ללמוד בצורה מסודרת.\n\n' +
        '### מה תקבלו בסדנה?\n\n' +
        '- כל החומרים כלולים.\n' +
        '- כיבוד מעשה ידיי וקפה משובח.\n' +
        '- קבוצת וואטספ קטנה וייחודית לסדנה.\n'
    },
    {
      id: 'advanced-circle',
      label: 'חוג רקמה למנוסות',
      blurb: 'מפגש חודשי למי שכבר יודעת לרקום',
      slugPrefix: 'monthly-meeting',
      defaultTime: '11:00',
      title: 'מפגש רקמה ברחובות',
      subtitle: 'רביעי בבוקר אחת לחודש',
      category: 'advanced',
      cart_price: 110,
      price_per: 'participant',
      spots: 8,
      packs: [],
      filter_months: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'],
      location: 'רח׳ אייזנברג, רחובות',
      body:
        '## פרטי מפגשי רקמה למנוסות\n\n' +
        '**מיקום:** רח׳ אייזנברג, רחובות  \n' +
        '**שעה:** 11:00-13:00  \n' +
        '**מחיר:** 110 ש"ח למשתתף  \n' +
        '**מספר משתתפות:** עד 8\n\n' +
        '### למי המפגש מתאים?\n\n' +
        '- לכל מי שכבר יודעת לרקום.\n' +
        '- לכל מי שרוצה להמשיך לרקום בחברותא.\n' +
        '- למי שרוצה לאתגר עצמה בתכים חדשים.\n' +
        '- למי שרוצה להוסיף שימוש בצבעי מים, טושים ועוד. לצד הרקמה.\n' +
        '- - לא מתאים למי שאין לה שום נסיון ברקמה.\n' +
        '- - ללא תינוקות מגיל זחילה ומעלה.\n\n' +
        '### מתי מתקיימים המפגשים הקרובים?\n' +
        '- המפגש הקרוב יתקיים ב{{DATE_DMY}}.\n\n' +
        '### מה תקבלו במפגש?\n\n' +
        '- חוטים לשימוש חופשי במהלך השיעור (של חברת DMC הצרפתית).\n' +
        '- שימוש בצבעי מים, דפים, מכחולים.\n' +
        '- עוגיות מעשה ידיי.\n' +
        '- חברותא של רוקמות, מיוחדת במינה. לצד קפה ומאפה משובחים.\n'
    }
  ];

  function findTemplate(id) {
    return WORKSHOP_TEMPLATES.filter(function (template) { return template.id === id; })[0] || null;
  }

  function meetingDates(parts, count) {
    var out = [];
    var n = count || 4;
    for (var i = 0; i < n; i++) {
      var date = new Date(parts.year, parts.month - 1, parts.day + (i * 7));
      out.push(date.getDate() + '.' + (date.getMonth() + 1));
    }
    return out.join(', ');
  }

  function templateTokens(parts, template) {
    var yy = String(parts.year).slice(-2);
    var weekday = WEEKDAYS_HE[new Date(parts.year, parts.month - 1, parts.day).getDay()] || '';
    return {
      DATE_DM: parts.day + '.' + parts.month,
      DATE_DMY: parts.day + '.' + parts.month + '.' + yy,
      DAY: String(parts.day),
      MONTH: String(parts.month),
      MONTH_HE: MONTHS_HE[parts.month] || '',
      WEEKDAY: weekday,
      MEETINGS: meetingDates(parts, template && template.meetingCount)
    };
  }

  function fillTokens(text, tokens) {
    return String(text || '').replace(/\{\{([A-Z0-9_]+)\}\}/g, function (match, key) {
      return tokens[key] != null ? tokens[key] : match;
    });
  }

  /** Longer values first so `5.10.26` is not partially rewritten by `5.10`. */
  var TOKEN_SWAP_ORDER = ['MEETINGS', 'DATE_DMY', 'DATE_DM', 'MONTH_HE', 'WEEKDAY'];

  function swapTokenValues(text, fromTokens, toTokens) {
    var out = String(text || '');
    if (!fromTokens || !toTokens) return out;

    TOKEN_SWAP_ORDER.forEach(function (key) {
      var from = fromTokens[key];
      var to = toTokens[key];
      if (!from || to == null || from === to) return;
      out = out.split(from).join(to);
    });

    return out;
  }

  function freeTemplateSlug(base) {
    var root = String(base || 'workshop').replace(/^-+|-+$/g, '').slice(0, 50) || 'workshop';
    if (!findWorkshop(root)) return root;

    var n = 2;
    while (findWorkshop(root + '-' + n)) n += 1;
    return root + '-' + n;
  }

  function slugForTemplate(template, parts) {
    if (template.id === 'advanced-circle') {
      return freeTemplateSlug(template.slugPrefix);
    }
    var base = template.slugPrefix + '-' + parts.day + '-' + parts.month;
    return freeTemplateSlug(base);
  }

  function defaultDateForTemplate(template) {
    var now = new Date();
    var time = String((template && template.defaultTime) || '10:00').split(':');
    var hour = Number(time[0]) || 10;
    var minute = Number(time[1]) || 0;
    return (
      now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
      ' ' + pad(hour) + ':' + pad(minute)
    );
  }

  function workshopFromTemplate(template, dateValue) {
    var date = dateValue || defaultDateForTemplate(template);
    var parts = dateParts(date) || dateParts(defaultDateForTemplate(template));
    var tokens = templateTokens(parts, template);

    return {
      slug: slugForTemplate(template, parts),
      title: template.title,
      subtitle: fillTokens(template.subtitle, tokens),
      location: template.location || 'אייזנברג, רחובות',
      category: template.category || '',
      filter_months: (template.filter_months || []).slice(),
      date: parts.year + '-' + pad(parts.month) + '-' + pad(parts.day) + ' ' +
        pad(parts.hour) + ':' + pad(parts.minute),
      image: '',
      body: fillTokens(template.body, tokens),
      cart_price: template.cart_price || 0,
      price_per: template.price_per === 'workshop' ? 'workshop' : 'participant',
      spots: template.spots == null ? null : template.spots,
      form_url: '',
      packs: (template.packs || []).map(function (pack) {
        return { id: pack.id, name: pack.name, price: pack.price, places: pack.places };
      }),
      registration_full: false,
      registration_not_open: false,
      last_places: false,
      hide: true,
      _templateTokens: tokens
    };
  }

  function syncTemplateFromDate() {
    if (!activeTemplateId || editor.hidden) return;
    var template = findTemplate(activeTemplateId);
    if (!template) return;

    var parts = dateParts(dateInput.value);
    if (!parts) return;

    var tokens = templateTokens(parts, template);
    var nextSlug = slugForTemplate(template, parts);

    restoring = true;
    subtitleInput.value = fillTokens(template.subtitle, tokens);
    bodyInput.value = swapTokenValues(bodyInput.value, lastTemplateTokens, tokens);
    if (!slugInput.readOnly) slugInput.value = nextSlug;
    lastTemplateTokens = tokens;
    restoring = false;

    schedulePreview();
    record('עדכון לפי תאריך', 'template-date');
  }

  function setTypeBanner(template) {
    if (!typeBanner) return;
    if (!template) {
      typeBanner.hidden = true;
      if (typeBannerLabel) typeBannerLabel.textContent = '';
      return;
    }
    if (typeBannerLabel) typeBannerLabel.textContent = template.label;
    typeBanner.hidden = false;
  }

  function renderTypeChooser() {
    if (!typeChooserList) return;
    typeChooserList.innerHTML = WORKSHOP_TEMPLATES.map(function (template) {
      return (
        '<li><button type="button" class="admin-type-chooser__card" data-template="' +
        escapeHtml(template.id) + '">' +
        '<span class="admin-type-chooser__name">' + escapeHtml(template.label) + '</span>' +
        '<p class="admin-type-chooser__blurb">' + escapeHtml(template.blurb) + '</p>' +
        '</button></li>'
      );
    }).join('');
  }

  function showTypeChooser() {
    var go = function () {
      current = null;
      activeTemplateId = null;
      editor.hidden = true;
      listView.hidden = true;
      if (typeChooser) typeChooser.hidden = false;
      renderTypeChooser();
      show(typeChooserMessage, '');
      window.scrollTo(0, 0);
    };

    if (isDirty()) {
      return saveSpots().then(go).catch(function (error) {
        show(boardMessage, error.message || 'לא הצלחנו לשמור את המקומות לפני העריכה', 'error');
      });
    }

    go();
  }

  function hideTypeChooser() {
    if (typeChooser) typeChooser.hidden = true;
  }

  /* ------------------------------------------------------------------- packs */

  /* A pack's id is the variant a cart holds, so an existing one is carried
     through the form rather than derived again from its name — renaming the
     pack, or just saving an unrelated field, must not strand a full cart. */
  function packRowHtml(pack, index) {
    pack = pack || {};
    return (
      '<div class="admin-pack" data-pack-id="' + escapeHtml(pack.id || '') + '">' +
      '<div class="admin-pack__heading">' +
      '<p class="admin-pack__label">חבילה ' + (index + 1) + '</p>' +
      '<button type="button" class="admin-pack__remove" data-remove-pack>הסרה</button>' +
      '</div>' +
      '<div class="admin-pack__fields">' +
      '<label class="admin-pack__field"><span>שם</span>' +
      '<input class="form__input" data-pack="name" placeholder="למשל: שתי משתתפות ביחד" value="' +
      escapeHtml(pack.name || '') + '"></label>' +
      '<label class="admin-pack__field"><span>מחיר (₪)</span>' +
      '<input class="form__input" data-pack="price" type="number" min="1" step="1" dir="ltr" value="' +
      escapeHtml(pack.price || '') + '"></label>' +
      '<label class="admin-pack__field"><span>מקומות</span>' +
      '<input class="form__input" data-pack="places" type="number" min="1" step="1" dir="ltr" value="' +
      escapeHtml(pack.places == null ? 1 : pack.places) + '"></label>' +
      '</div></div>'
    );
  }

  function renderPacks(packs) {
    packsEl.innerHTML = (packs || []).map(packRowHtml).join('');
  }

  function renumberPacks() {
    Array.prototype.forEach.call(packsEl.querySelectorAll('.admin-pack__label'), function (label, index) {
      label.textContent = 'חבילה ' + (index + 1);
    });
  }

  /** Every row as it stands, blank ones included, so history can restore one. */
  function packRows() {
    return Array.prototype.map.call(packsEl.querySelectorAll('.admin-pack'), function (row) {
      return {
        id: row.getAttribute('data-pack-id') || '',
        name: (row.querySelector('[data-pack="name"]') || {}).value || '',
        price: (row.querySelector('[data-pack="price"]') || {}).value || '',
        places: (row.querySelector('[data-pack="places"]') || {}).value || ''
      };
    });
  }

  function readPacks() {
    return packRows().filter(function (pack) {
      return String(pack.name).trim() || String(pack.price).trim();
    });
  }

  /* ----------------------------------------------------------------- preview */

  function packPrices(packs) {
    return (packs || [])
      .map(function (pack) { return Number(pack.price); })
      .filter(function (n) { return n > 0; });
  }

  /** Per-participant fare: cart_price wins; packs are optional discounts on top. */
  function effectivePrice(workshop) {
    if (Number(workshop.cart_price) > 0) return Number(workshop.cart_price);
    var prices = packPrices(workshop.packs);
    if (prices.length) return Math.min.apply(null, prices);
    return 0;
  }

  function packsForBooking(workshop) {
    var packs = (workshop.packs || []).filter(function (pack) { return Number(pack.price) > 0; });
    var unit = effectivePrice(workshop);
    if (!packs.length || !(unit > 0)) return packs;
    var hasSingle = packs.some(function (pack) { return Number(pack.places) === 1; });
    if (hasSingle) return packs;
    return [{ id: 'one', name: 'משתתפת אחת', price: unit, places: 1 }].concat(packs);
  }

  /**
   * Headline "מ־₪…" rate: the cheapest pack price ÷ places (e.g. ₪600 / 2 =
   * ₪300), not the solo fare. Cart still charges cart_price for one place.
   */
  function fromPrice(workshop) {
    var unit = effectivePrice(workshop);
    var packs = packsForBooking(workshop);
    if (!packs.length) return unit;
    var best = unit > 0 ? unit : Infinity;
    packs.forEach(function (pack) {
      var places = Number(pack.places);
      if (!(places > 0)) places = 1;
      var each = Math.floor(Number(pack.price) / places);
      if (each > 0 && each < best) best = each;
    });
    return best === Infinity ? 0 : best;
  }

  function priceUnit(workshop) {
    return workshop.price_per === 'workshop' ? 'לסדנה' : 'למשתתפת';
  }

  /** Mothers embroidery course (not a one-off pamper morning). */
  function isMothersEmbroidery(workshop) {
    if (workshop.category !== 'mothers') return false;
    var title = String(workshop.title || '');
    return title.indexOf('רקמה') !== -1 || title.indexOf('רוקמות') !== -1;
  }

  /** Round-half-up ₪ per meeting for the 4-session mothers embroidery package. */
  function perSessionPrice(workshop) {
    var price = effectivePrice(workshop);
    if (!(price > 0) || !isMothersEmbroidery(workshop)) return 0;
    return Math.round(price / 4);
  }

  function spotsOf(workshop) {
    var raw = workshop.spots;
    if (raw == null || raw === '') return null;
    var n = Number(raw);
    return Number.isInteger(n) ? n : null;
  }

  function isSoldOut(workshop) {
    return Boolean(workshop.registration_full) || spotsOf(workshop) === 0;
  }

  function hideRemainingSpots(workshop) {
    if (workshop.hide_remaining_spots) return true;
    var spots = spotsOf(workshop);
    // Mothers courses: keep the count private until 4 or fewer places remain.
    return workshop.category === 'mothers' && spots != null && spots > 4;
  }

  function isLastPlaces(workshop) {
    if (workshop.last_places) return true;
    // Mothers: badge is opt-in via the checkbox only (no auto from low stock).
    if (workshop.category === 'mothers') return false;
    if (workshop.price_per === 'workshop' || hideRemainingSpots(workshop)) return false;
    var spots = spotsOf(workshop);
    return spots != null && spots > 0 && spots <= 3;
  }

  function statusLabel(workshop) {
    if (workshop.hide) return 'מוסתרת';
    if (workshop.registration_not_open) return 'לפני פתיחת הרשמה';
    if (isSoldOut(workshop)) return 'מלאה';
    var spots = spotsOf(workshop);
    if (spots != null) return 'מקומות: ' + spots;
    return 'פתוחה';
  }

  function badgeText(workshop) {
    if (workshop.registration_not_open) return 'ההרשמה תיפתח בקרוב';
    if (isSoldOut(workshop)) return 'אין מקומות פנויים';
    if (isLastPlaces(workshop)) {
      var spots = spotsOf(workshop);
      return spots === 1 ? 'מקום אחרון' : 'מקומות אחרונים';
    }
    return '';
  }

  var CATEGORY_LABELS = {
    beginners: 'למתחילות',
    advanced: 'למתקדמות',
    mothers: 'לאמהות בחל״ד',
    'all-levels': 'לכל הרמות',
    hosting: 'אירוח',
    baskets: 'קליעת סלים'
  };

  function categoryLabel(workshop) {
    return CATEGORY_LABELS[workshop && workshop.category] || '';
  }

  function fakeButton(label, extraClass, variant) {
    var tone = variant === 'waitlist' ? 'button--waitlist' : 'button--primary';
    return (
      '<button type="button" class="button ' + tone + (extraClass ? ' ' + extraClass : '') +
      '" tabindex="-1" aria-hidden="true">' + escapeHtml(label) + '</button>'
    );
  }

  function cardHtml(workshop) {
    var image = workshop.image ? previewSrc(workshop.image) : '';
    var badge = badgeText(workshop);
    // Mirrors project-card.html: last-places (black) and sold-out (black
    // on light gray, via .sold-out-badge) share the same small badge in
    // the top-right corner of the image; only the opening-soon badge
    // keeps the old large bottom-right .registration-full.
    var badgeClass = 'registration-full';
    if (!workshop.registration_not_open && isSoldOut(workshop)) {
      badgeClass += ' sold-out-badge';
    } else if (!workshop.registration_not_open && isLastPlaces(workshop)) {
      badgeClass = 'last-places-badge';
    }
    var price = effectivePrice(workshop);
    var soldOut = isSoldOut(workshop);

    var footer = '';
    if (!workshop.registration_not_open && soldOut) {
      footer = fakeButton('הירשמי לרשימת המתנה', 'project__add', 'waitlist');
    } else if (workshop.registration_not_open) {
      footer = fakeButton('עדכני אותי כשההרשמה נפתחת', 'project__add', 'waitlist');
    } else if ((price > 0 || workshop.form_url) && !workshop.registration_not_open && !soldOut) {
      footer = fakeButton('פרטים נוספים', 'project__add');
    }

    return (
      '<article class="project' + (workshop.hide ? ' is-preview-hidden' : '') + '">' +
      '<div class="project__content">' +
      '<span class="project__image">' +
      (image ? '<img src="' + escapeHtml(image) + '" alt="">' : '') +
      (badge ? '<div class="' + badgeClass + '">' + escapeHtml(badge) + '</div>' : '') +
      '</span>' +
      '<div class="project__info">' +
      (categoryLabel(workshop) ? '<div class="project__category">' + escapeHtml(categoryLabel(workshop)) + '</div>' : '') +
      '<h3 class="project__title"><span>' + escapeHtml(workshop.title || 'שם הסדנה') + '</span></h3>' +
      (workshop.subtitle ? '<div class="project__subtitle">' + escapeHtml(workshop.subtitle) + '</div>' : '') +
      (footer ? '<div class="project__footer">' + footer + '</div>' : '') +
      '</div></div></article>'
    );
  }

  function bookingHtml(workshop) {
    var price = effectivePrice(workshop);
    if (!(price > 0)) {
      if (!workshop.form_url) return '';
      return '<div class="section__navigation">' + fakeButton('הרשמי לסדנה זו', 'section-button') + '</div>';
    }

    var packs = packsForBooking(workshop);
    var spots = spotsOf(workshop);
    // Keep the count private while more than 4 places are open.
    var showSpots =
      spots != null && spots <= 4 && workshop.price_per !== 'workshop' && !hideRemainingSpots(workshop);

    var body = '';
    // Mothers embroidery: price is only in the page head; CTA is the button.
    if (!packs.length && !isMothersEmbroidery(workshop)) {
      body +=
        '<div class="workshop-booking__head">' +
        '<span class="workshop-booking__price">₪' + escapeHtml(price) + '</span>' +
        '<span class="workshop-booking__per">' + priceUnit(workshop) + '</span>' +
        '</div>';
    }

    if (showSpots) {
      body +=
        '<p class="workshop-booking__spots">' +
        (spots === 1
          ? 'מקום אחרון — נותר 1'
          : spots <= 3
            ? 'מקומות אחרונים — נותרו ' + spots
            : 'נותרו ' + spots + ' מקומות') +
        '</p>';
    }

    if (packs.length) {
      body += '<div class="workshop-booking__packs">' + packs.map(function (pack) {
        var places = Number(pack.places) || 1;
        var saved = places > 1 ? price * places - Number(pack.price) : 0;
        return (
          '<button type="button" class="button button--primary workshop-booking__pack" tabindex="-1" aria-hidden="true">' +
          '<span class="workshop-booking__pack-name">' + escapeHtml(pack.name || 'חבילה') + '</span>' +
          '<span class="workshop-booking__pack-price">₪' + escapeHtml(pack.price) + '</span>' +
          (saved > 0 ? '<span class="workshop-booking__pack-save">חוסכות ₪' + escapeHtml(saved) + '</span>' : '') +
          '</button>'
        );
      }).join('') + '</div>';
    } else {
      body += fakeButton(
        workshop.price_per === 'workshop' ? 'הזמיני סדנה זו' : 'הרשמי לסדנה זו',
        'section-button'
      );
    }

    body +=
      '<p class="workshop-booking__note">ההרשמה עוברת לסל הקניות — אפשר להוסיף עוד משתתפות, סדנאות או מוצרים מהחנות ולשלם הכל בתשלום מאובטח אחד.</p>';

    return '<div class="workshop-booking">' + body + '</div>';
  }

  function pageHtml(workshop) {
    var badge = badgeText(workshop);
    var price = effectivePrice(workshop);
    var image = workshop.image ? previewSrc(workshop.image) : '';
    var soldOut = isSoldOut(workshop);
    var priceLine = '';
    if (price > 0 && !soldOut && !workshop.registration_not_open) {
      var packs = packsForBooking(workshop);
      var shown = packs.length ? fromPrice(workshop) : price;
      var perSession = !packs.length ? perSessionPrice(workshop) : 0;
      if (perSession > 0) {
        priceLine =
          '<div class="project-price project-price--sessions">' +
          '<span class="project-price__main">4 מפגשים · ' + escapeHtml(perSession) + ' ₪ למפגש</span>' +
          '<span class="project-price__detail">(סה״כ ₪' + escapeHtml(shown) + ')</span>' +
          '</div>';
      } else {
        priceLine =
          '<div class="project-price">' +
          (packs.length > 1 ? 'מ־' : '') + '₪' + escapeHtml(shown) + ' ' + priceUnit(workshop) +
          '</div>';
      }
    }

    var content = workshop.registration_not_open
      ? '<p>פרטי הסדנה יפורסמו בקרוב.</p>' +
        '<div class="workshop-booking workshop-booking--waitlist">' +
        fakeButton('עדכני אותי כשההרשמה נפתחת', 'section-button', 'waitlist') +
        '<p class="workshop-booking__note">כשההרשמה תיפתח אכתוב על זה בניוזלטר, יחד עם סדנאות ומוצרים נוספים. מייל אחד מדי פעם, בלי להציף.</p>' +
        '</div>'
      : renderMarkdown(workshop.body);

    var booking = '';
    if (!workshop.registration_not_open) {
      if (soldOut) {
        booking =
          '<div class="workshop-booking workshop-booking--waitlist">' +
          fakeButton('הירשמי לרשימת המתנה', 'section-button', 'waitlist') +
          '<p class="workshop-booking__note">הסדנה מלאה כרגע. אפשר להירשם לניוזלטר ואעדכן כשנפתח מקום — בלי ספאם, רק כשיש מה לספר.</p>' +
          '</div>';
      } else {
        booking = bookingHtml(workshop);
      }
    }

    return (
      '<div class="page-head">' +
      '<h1 class="page-title">' + escapeHtml(workshop.title || 'שם הסדנה') + '</h1>' +
      (badge ? '<div class="registration-full-text">' + escapeHtml(badge) + '</div>' : '') +
      (categoryLabel(workshop) ? '<p class="project-category">' + escapeHtml(categoryLabel(workshop)) + '</p>' : '') +
      (workshop.subtitle ? '<p class="project-subtitle">' + escapeHtml(workshop.subtitle) + '</p>' : '') +
      priceLine +
      '</div>' +
      '<div class="admin-preview__markdown">' + content + '</div>' +
      booking +
      (image
        ? '<div class="page-image"><div class="project-image-container">' +
          '<img src="' + escapeHtml(image) + '" alt="">' +
          '</div></div>'
        : '')
    );
  }

  function updatePreview() {
    if (!previewCard || !previewPage || editor.hidden) return;

    var workshop = readEditor();
    var hiddenNote = workshop.hide
      ? '<p class="admin-preview__hidden">מוסתרת — הסדנה לא תופיע ברשימה ולא תהיה בסל</p>'
      : '';

    // A page's address does not always follow its slug, so an existing one is
    // read off the page rather than guessed from the name in the form.
    var url = (current && current.permalink) || (workshop.slug ? '/projects/' + workshop.slug + '/' : '');

    previewCard.innerHTML = '<h3 class="admin-preview__label">ברשימת הסדנאות</h3>' + hiddenNote + cardHtml(workshop);
    previewPage.innerHTML =
      '<h3 class="admin-preview__label">עמוד הסדנה</h3>' +
      (url ? '<p class="admin-preview__url" dir="ltr">' + escapeHtml(url) + '</p>' : '') +
      '<div class="admin-preview__page">' + pageHtml(workshop) + '</div>';
  }

  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(updatePreview, 120);
  }

  /* -------------------------------------------------------------------- list */

  function snapshot(list) {
    var map = {};
    (list || []).forEach(function (workshop) {
      map[workshop.slug] = {
        spots: workshop.spots == null ? null : Number(workshop.spots),
        registration_full: Boolean(workshop.registration_full),
        hide: Boolean(workshop.hide)
      };
    });
    return map;
  }

  function orderOf(list) {
    return (list || []).map(function (workshop) { return workshop.slug; }).join('|');
  }

  function isDirty() {
    if (orderOf(workshops) !== originalOrder) return true;

    return workshops.some(function (workshop) {
      var before = original[workshop.slug] || {};
      var spots = workshop.spots == null ? null : Number(workshop.spots);
      return (
        spots !== (before.spots == null ? null : Number(before.spots)) ||
        Boolean(workshop.registration_full) !== Boolean(before.registration_full) ||
        Boolean(workshop.hide) !== Boolean(before.hide)
      );
    });
  }

  function cardMeta(workshop) {
    var parts = [];
    var when = formatDate(workshop.date);
    if (when) parts.push(when);
    if (workshop.subtitle) parts.push(workshop.subtitle);
    var cat = categoryLabel(workshop);
    if (cat) parts.push(cat);

    var price = effectivePrice(workshop);
    if (price > 0) {
      var cardPacks = packsForBooking(workshop);
      var shown = cardPacks.length ? fromPrice(workshop) : price;
      parts.push((cardPacks.length > 1 ? 'מ־' : '') + '₪' + shown + ' ' + priceUnit(workshop));
    } else parts.push('בלי הרשמה בסל');

    return parts.join(' · ');
  }

  /** The arrows, the grip and the position this row is currently in. */
  function orderControlsHtml(index) {
    return (
      '<div class="admin-card__order">' +
      '<button type="button" class="admin-card__move" data-move="up" title="העלאה" aria-label="העלאה">↑</button>' +
      '<span class="admin-card__rank" dir="ltr">' + (index + 1) + '</span>' +
      '<button type="button" class="admin-card__move" data-move="down" title="הורדה" aria-label="הורדה">↓</button>' +
      '<span class="admin-card__grip" data-drag-handle draggable="true" title="גרירה" aria-hidden="true">⠿</span>' +
      '</div>'
    );
  }

  function render() {
    listEl.innerHTML = workshops.map(function (workshop, index) {
      return (
        '<li class="admin-card" data-slug="' + escapeHtml(workshop.slug) + '">' +
        orderControlsHtml(index) +
        (workshop.image
          ? '<img class="admin-card__thumb" src="' + escapeHtml(previewSrc(workshop.image)) + '" alt="">'
          : '<span class="admin-card__thumb admin-card__thumb--empty"></span>') +
        '<div class="admin-card__body">' +
        '<div class="admin-card__head">' +
        '<strong>' + escapeHtml(workshop.title) + '</strong>' +
        '<span class="admin-card__badge">' + escapeHtml(statusLabel(workshop)) + '</span>' +
        '</div>' +
        '<p class="admin-card__meta">' + escapeHtml(cardMeta(workshop)) + '</p>' +
        '<label class="admin-stock">מקומות פנויים' +
        '<input type="number" class="admin-stock__input" data-spots min="0" step="1" dir="ltr" placeholder="—"' +
        (workshop.spots == null ? '' : ' value="' + escapeHtml(workshop.spots) + '"') +
        '></label>' +
        '<label class="admin-check"><input type="checkbox" data-flag="registration_full"' +
        (workshop.registration_full ? ' checked' : '') + '> ההרשמה מלאה</label>' +
        '<label class="admin-check"><input type="checkbox" data-flag="hide"' +
        (workshop.hide ? ' checked' : '') + '> הסתר מהאתר</label>' +
        '<div class="admin-card__actions">' +
        '<button type="button" class="admin-card__edit" data-edit="' + escapeHtml(workshop.slug) + '">עריכה</button>' +
        '<button type="button" class="admin-card__edit" data-duplicate="' + escapeHtml(workshop.slug) + '">שכפול</button>' +
        '</div>' +
        '</div></li>'
      );
    }).join('');

    if (!workshops.length) {
      listEl.innerHTML = '<li class="admin-hint">עוד אין סדנאות. אפשר להתחיל מ«סדנה חדשה».</li>';
    }

    if (reorder) reorder.refresh();
    saveSpotsBtn.disabled = !isDirty();
  }

  /** Renumber in place: re-rendering here would take the focus off the arrow. */
  function syncRanks() {
    Array.prototype.forEach.call(listEl.querySelectorAll('.admin-card__rank'), function (el, index) {
      el.textContent = index + 1;
    });
  }

  function renderStats() {
    if (!statsEl) return;

    var open = workshops.filter(function (workshop) {
      return !workshop.hide && !isSoldOut(workshop) && !workshop.registration_not_open;
    }).length;

    statsEl.textContent = workshops.length
      ? workshops.length + ' סדנאות · ' + open + ' פתוחות להרשמה'
      : '';
  }

  function findWorkshop(slug) {
    return workshops.filter(function (workshop) { return workshop.slug === slug; })[0] || null;
  }

  function savedMessage(data, lead) {
    return (lead ? lead + ' ' : '') + (data && data.target === 'local'
      ? 'האתר יתעדכן אחרי שהוא ייבנה מחדש.'
      : 'האתר יתעדכן אחרי הבילד ב-Vercel (בדרך כלל עד דקה-שתיים).');
  }

  function saveSpots() {
    saveSpotsBtn.disabled = true;
    show(boardMessage, 'שומרת…', 'info');

    // The position is the row's place in this list, so saving is what turns a
    // drag into the order the site will show.
    var payload = workshops.map(function (workshop, index) {
      return {
        slug: workshop.slug,
        spots: workshop.spots,
        registration_full: workshop.registration_full,
        hide: workshop.hide,
        order: index + 1
      };
    });

    return api('POST', { action: 'stock', workshops: payload }).then(function (data) {
      original = snapshot(workshops);
      originalOrder = orderOf(workshops);
      render();
      var changed = (data.changed || []).length;
      show(boardMessage, changed ? savedMessage(data, 'נשמר.') : 'אין שינויים לשמור', changed ? 'ok' : 'info');
      return data;
    });
  }

  /* ------------------------------------------------------------------ editor */

  function filterMonthInputs() {
    return filterMonthsGroup
      ? Array.prototype.slice.call(filterMonthsGroup.querySelectorAll('input[name="workshop-filter-month"]'))
      : [];
  }

  function readFilterMonths() {
    return filterMonthInputs()
      .filter(function (input) { return input.checked; })
      .map(function (input) { return input.value; });
  }

  function setFilterMonths(months) {
    var selected = {};
    (months || []).forEach(function (month) { selected[String(month)] = true; });
    filterMonthInputs().forEach(function (input) {
      input.checked = Boolean(selected[input.value]);
    });
  }

  function blankWorkshop() {
    var now = new Date();
    now.setMinutes(0, 0, 0);
    return {
      slug: '',
      title: '',
      subtitle: '',
      location: 'אייזנברג, רחובות',
      category: '',
      filter_months: [],
      date: now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':00',
      image: '',
      body: '',
      cart_price: 0,
      price_per: 'participant',
      spots: null,
      form_url: '',
      packs: [],
      registration_full: false,
      registration_not_open: false,
      last_places: false,
      hide: false
    };
  }

  /** `rehovot-spring` → `rehovot-spring-copy`, or `-copy-2` once that is taken. */
  function freeSlug(slug) {
    // The server trims a slug to 60 characters, so leave the suffix room rather
    // than let it be the part that gets cut off.
    var base = String(slug || 'workshop').slice(0, 50) + '-copy';
    if (!findWorkshop(base)) return base;

    var n = 2;
    while (findWorkshop(base + '-' + n)) n += 1;
    return base + '-' + n;
  }

  /**
   * A workshop copied into a new one, ready for the editor. It starts hidden:
   * a duplicate is the draft of the next workshop, not a second live page
   * saying the same thing as the first.
   */
  function duplicateOf(workshop) {
    var copy = {};
    Object.keys(workshop).forEach(function (key) { copy[key] = workshop[key]; });

    copy.title = (workshop.title || workshop.slug) + ' עותק';
    copy.slug = freeSlug(workshop.slug);
    copy.hide = true;
    copy.packs = (workshop.packs || []).map(function (pack) {
      return { id: pack.id, name: pack.name, price: pack.price, places: pack.places };
    });

    // The file, the URL and the place in the listing belong to the page being
    // copied, and the copy earns its own when it is saved.
    delete copy.file;
    delete copy.permalink;
    delete copy.order;
    delete copy.id;

    return copy;
  }

  function syncPricePer() {
    var perWorkshop = pricePerSelect.value === 'workshop';
    // A price for the whole session has no places to count and nothing to
    // split into packs, so both stop applying.
    spotsGroup.hidden = perWorkshop;
    packsGroup.hidden = perWorkshop;
  }

  function fillEditor(workshop, options) {
    var opts = options || {};
    // A duplicate arrives with a slug already filled in and nothing behind it
    // on the site, so whether this is an edit is not something the slug knows.
    current = opts.isNew || !(workshop && workshop.slug) ? null : workshop;
    activeTemplateId = opts.templateId || null;
    lastTemplateTokens = (workshop && workshop._templateTokens) || null;
    var data = workshop || blankWorkshop();
    var template = activeTemplateId ? findTemplate(activeTemplateId) : null;

    editorTitle.textContent = opts.heading || (current ? 'עריכת ' + (data.title || data.slug) : 'סדנה חדשה');
    slugInput.value = data.slug || '';
    slugInput.readOnly = Boolean(current);
    slugHint.textContent = current
      ? 'הכתובת של סדנה שכבר קיימת לא משתנה — קישורים שנשלחו כבר מצביעים עליה.'
      : 'באנגלית, אותיות קטנות ומקפים. ריק = ייגזר משם הסדנה.';

    titleInput.value = data.title || '';
    subtitleInput.value = data.subtitle || '';
    if (locationInput) locationInput.value = data.location || '';
    if (categorySelect) categorySelect.value = data.category || '';
    dateInput.value = toLocalInput(data.date);
    setFilterMonths(data.filter_months || []);
    imageInput.value = data.image || '';
    bodyInput.value = data.body || '';
    pricePerSelect.value = data.price_per === 'workshop' ? 'workshop' : 'participant';
    priceInput.value = Number(data.cart_price) > 0 ? data.cart_price : '';
    spotsInput.value = data.spots == null ? '' : data.spots;
    formUrlInput.value = data.form_url || '';
    fullInput.checked = Boolean(data.registration_full);
    lastPlacesInput.checked = Boolean(data.last_places);
    notOpenInput.checked = Boolean(data.registration_not_open);
    hideInput.checked = Boolean(data.hide);
    renderPacks(data.packs || []);

    linkBox.hidden = true;
    editorDelete.hidden = !current;
    syncPricePer();
    setTypeBanner(template);
    show(editorMessage, '');

    // A save is a floor, not a step: undoing past it would suggest it could be
    // taken back, and the page is already committed by then.
    resetHistory(opts.history || (current ? 'הסדנה נפתחה' : 'סדנה חדשה'));
  }

  function readEditor() {
    var perWorkshop = pricePerSelect.value === 'workshop';
    var spotsRaw = String(spotsInput.value || '').trim();

    return {
      slug: slugInput.value.trim().toLowerCase(),
      title: titleInput.value.trim(),
      subtitle: subtitleInput.value.trim(),
      location: locationInput ? locationInput.value.trim() : '',
      category: categorySelect ? categorySelect.value : '',
      filter_months: readFilterMonths(),
      date: dateInput.value,
      image: imageInput.value.trim(),
      body: bodyInput.value,
      cart_price: priceInput.value,
      price_per: perWorkshop ? 'workshop' : 'participant',
      spots: perWorkshop || spotsRaw === '' ? null : Number(spotsRaw),
      form_url: formUrlInput.value.trim(),
      packs: perWorkshop ? [] : readPacks(),
      registration_full: fullInput.checked,
      registration_not_open: notOpenInput.checked,
      last_places: lastPlacesInput.checked,
      hide: hideInput.checked
    };
  }

  /* ----------------------------------------------------------------- history

     Every change to the form becomes a version, and Ctrl+Z walks back through
     them. The browser's own undo is deliberately displaced: it only knows
     about one field at a time and nothing about uploading an image or
     removing a pack, so leaving it in place would mean two undo stacks that
     disagree about what the last change was. */

  var VERSION_LIMIT = 100;

  /* A burst of typing in one field is one version. Recording a version per
     keystroke would bury the steps worth returning to under a step per
     letter. */
  var TYPING_GROUP_MS = 700;

  var FIELD_LABELS = {
    'workshop-title': 'שם הסדנה',
    'workshop-subtitle': 'תת כותרת',
    'workshop-location': 'מיקום',
    'workshop-category': 'קטגוריה',
    'workshop-date': 'תאריך ושעה',
    'workshop-slug': 'מזהה',
    'workshop-image': 'תמונה ראשית',
    'workshop-body': 'תוכן העמוד',
    'workshop-price-per': 'אופן הגבייה',
    'workshop-price': 'מחיר',
    'workshop-spots': 'מקומות פנויים',
    'workshop-form-url': 'קישור הרשמה',
    'workshop-registration-full': 'ההרשמה מלאה',
    'workshop-last-places': 'מקומות אחרונים',
    'workshop-registration-not-open': 'ההרשמה לא נפתחה',
    'workshop-hide': 'הסתרה מהאתר'
  };

  var versions = [];
  var versionAt = -1;
  var openGroup = '';
  var groupTimer;
  var restoring = false;

  /** Everything the form holds. Caret is kept aside so it never counts as a change. */
  function editorSnapshot() {
    var active = document.activeElement;
    var caret = active && typeof active.selectionStart === 'number'
      ? [active.selectionStart, active.selectionEnd]
      : null;

    return {
      fields: {
        title: titleInput.value,
        subtitle: subtitleInput.value,
        location: locationInput ? locationInput.value : '',
        category: categorySelect ? categorySelect.value : '',
        filter_months: readFilterMonths(),
        date: dateInput.value,
        slug: slugInput.value,
        image: imageInput.value,
        body: bodyInput.value,
        price_per: pricePerSelect.value,
        cart_price: priceInput.value,
        spots: spotsInput.value,
        form_url: formUrlInput.value,
        registration_full: fullInput.checked,
        last_places: lastPlacesInput.checked,
        registration_not_open: notOpenInput.checked,
        hide: hideInput.checked,
        packs: packRows()
      },
      focus: active && active.id ? active.id : '',
      caret: caret
    };
  }

  function applySnapshot(version) {
    var fields = version.fields;

    restoring = true;
    titleInput.value = fields.title;
    subtitleInput.value = fields.subtitle;
    if (locationInput) locationInput.value = fields.location || '';
    if (categorySelect) categorySelect.value = fields.category || '';
    setFilterMonths(fields.filter_months || []);
    dateInput.value = fields.date;
    slugInput.value = fields.slug;
    imageInput.value = fields.image;
    bodyInput.value = fields.body;
    pricePerSelect.value = fields.price_per;
    priceInput.value = fields.cart_price;
    spotsInput.value = fields.spots;
    formUrlInput.value = fields.form_url;
    fullInput.checked = fields.registration_full;
    lastPlacesInput.checked = fields.last_places;
    notOpenInput.checked = fields.registration_not_open;
    hideInput.checked = fields.hide;
    renderPacks(fields.packs);
    syncPricePer();
    restoring = false;

    // Putting the caret back where it was is what makes undoing a burst of
    // typing feel like undoing rather than like reloading the form.
    var focused = version.focus && document.getElementById(version.focus);
    if (focused && !focused.closest('[hidden]')) {
      focused.focus();
      if (version.caret && typeof focused.setSelectionRange === 'function') {
        try {
          focused.setSelectionRange(version.caret[0], version.caret[1]);
        } catch (error) {
          /* A number input refuses a selection range in some browsers. */
        }
      }
    }

    updatePreview();
  }

  function sameFields(a, b) {
    return JSON.stringify(a.fields) === JSON.stringify(b.fields);
  }

  function record(label, groupKey) {
    if (restoring || editor.hidden) return;

    var version = editorSnapshot();
    if (versionAt >= 0 && sameFields(versions[versionAt], version)) return;

    // Stepping back and then editing replaces what was undone: the versions
    // ahead described a future this edit has just ruled out.
    versions.length = versionAt + 1;

    var extendsGroup = groupKey && openGroup === groupKey && versionAt > 0;
    if (extendsGroup) {
      versions[versionAt] = { label: versions[versionAt].label, at: Date.now(), fields: version.fields, focus: version.focus, caret: version.caret };
    } else {
      versions.push({ label: label, at: Date.now(), fields: version.fields, focus: version.focus, caret: version.caret });
      if (versions.length > VERSION_LIMIT) versions.shift();
      versionAt = versions.length - 1;
    }

    openGroup = groupKey || '';
    clearTimeout(groupTimer);
    if (groupKey) {
      groupTimer = setTimeout(function () { openGroup = ''; }, TYPING_GROUP_MS);
    }

    renderHistory();
  }

  function resetHistory(label) {
    versions = [];
    versionAt = -1;
    openGroup = '';
    clearTimeout(groupTimer);

    var version = editorSnapshot();
    versions.push({ label: label, at: Date.now(), fields: version.fields, focus: '', caret: null });
    versionAt = 0;

    renderHistory();
  }

  function goToVersion(index) {
    if (index < 0 || index >= versions.length || index === versionAt) return;

    versionAt = index;
    openGroup = '';
    clearTimeout(groupTimer);
    applySnapshot(versions[index]);
    renderHistory();
  }

  function undo() {
    if (versionAt <= 0) return;
    goToVersion(versionAt - 1);
  }

  function redo() {
    if (versionAt >= versions.length - 1) return;
    goToVersion(versionAt + 1);
  }

  function versionTime(at) {
    var date = new Date(at);
    return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }

  function renderHistory() {
    if (!historyEl) return;

    // Newest first, so the step just taken is the one under the cursor rather
    // than the one furthest down a growing list.
    var rows = [];
    for (var index = versions.length - 1; index >= 0; index--) {
      var entry = versions[index];
      rows.push(
        '<li><button type="button" class="admin-history__item' +
        (index === versionAt ? ' is-current' : '') +
        (index > versionAt ? ' is-undone' : '') +
        '" data-version="' + index + '">' +
        '<span class="admin-history__label">' + escapeHtml(entry.label) + '</span>' +
        '<span class="admin-history__time" dir="ltr">' + versionTime(entry.at) + '</span>' +
        '</button></li>'
      );
    }

    historyEl.innerHTML = rows.join('');
    if (undoBtn) undoBtn.disabled = versionAt <= 0;
    if (redoBtn) redoBtn.disabled = versionAt >= versions.length - 1;
  }

  function openEditor(workshop, options) {
    var go = function () {
      hideTypeChooser();
      fillEditor(workshop, options);
      listView.hidden = true;
      editor.hidden = false;
      window.scrollTo(0, 0);
      updatePreview();
      if (options && options.note) show(editorMessage, options.note, 'info');
      if (options && options.focusDate && dateInput) dateInput.focus();
      else if (options && options.focusImage && imageInput) imageInput.focus();
    };

    if (isDirty()) {
      return saveSpots().then(go).catch(function (error) {
        show(boardMessage, error.message || 'לא הצלחנו לשמור את המקומות לפני העריכה', 'error');
      });
    }

    go();
  }

  function closeEditor() {
    current = null;
    activeTemplateId = null;
    lastTemplateTokens = null;
    setTypeBanner(null);
    editor.hidden = true;
    hideTypeChooser();
    listView.hidden = false;
    show(editorMessage, '');
  }

  function load() {
    return api('GET').then(function (data) {
      workshops = data.workshops || [];
      original = snapshot(workshops);
      originalOrder = orderOf(workshops);
      render();
      renderStats();
      board.hidden = false;
      loginForm.hidden = true;
      logoutBtn.hidden = false;

      if (saveHint) {
        show(boardMessage, saveHint, 'ok');
        saveHint = '';
      } else {
        show(boardMessage, '');
      }
    });
  }

  /* ------------------------------------------------------------------ events */

  function loginQueryMessage(login) {
    if (!login) return '';
    if (login.kind === 'locked') return 'יותר מדי ניסיונות שגויים. נסי שוב בעוד כמה דקות';
    if (login.kind === 'ok') {
      return 'הסיסמה נכונה, אבל הדפדפן לא שמר את החיבור. נסי שוב מאותו חלון, בלי מצב פרטי.';
    }
    if (login.kind !== 'error') return '';
    var message = 'סיסמה שגויה';
    if (login.envName && login.envName !== 'production') {
      message += '. ב-Preview הסיסמה היא ADMIN_PASSWORD של סביבת Preview, לא של Production. אחרי שינוי צריך Redeploy.';
    }
    return message;
  }

  function takeLoginQuery() {
    var params = new URLSearchParams(window.location.search);
    var kind = params.get('login');
    var login = kind === 'error' || kind === 'locked' || kind === 'ok' ? { kind: kind, envName: params.get('env') || '' } : null;
    if (login && history.replaceState) history.replaceState({}, '', window.location.pathname);
    return login;
  }

  logoutBtn.addEventListener('click', function () {
    var form = document.createElement('form');
    form.method = 'post';
    form.action = loginForm.getAttribute('action') || '/api/admin/';
    [['action', 'logout'], ['next', window.location.pathname]].forEach(function (pair) {
      var input = document.createElement('input');
      input.type = 'hidden';
      input.name = pair[0];
      input.value = pair[1];
      form.appendChild(input);
    });
    document.body.appendChild(form);
    form.submit();
  });

  newBtn.addEventListener('click', function () {
    showTypeChooser();
  });

  if (typeChooserList) {
    typeChooserList.addEventListener('click', function (event) {
      var button = event.target.closest('[data-template]');
      if (!button) return;
      var template = findTemplate(button.getAttribute('data-template'));
      if (!template) return;

      openEditor(workshopFromTemplate(template), {
        isNew: true,
        templateId: template.id,
        heading: 'סדנה חדשה · ' + template.label,
        history: 'תבנית: ' + template.label,
        note: 'מילאתי את הפרטים לפי «' + template.label + '». עדכני תאריך ותמונה, ואפשר לשנות הכול לפני שמירה.',
        focusDate: true
      });
    });
  }

  if (typeBlankBtn) {
    typeBlankBtn.addEventListener('click', function () {
      openEditor(null, {
        isNew: true,
        heading: 'סדנה חדשה',
        history: 'סדנה ריקה'
      });
    });
  }

  if (typeCancelBtn) {
    typeCancelBtn.addEventListener('click', function () {
      hideTypeChooser();
      listView.hidden = false;
      show(typeChooserMessage, '');
    });
  }

  dateInput.addEventListener('change', function () {
    if (activeTemplateId) syncTemplateFromDate();
  });

  saveSpotsBtn.addEventListener('click', function () {
    saveSpots().catch(function (error) {
      show(boardMessage, error.message || 'לא הצלחנו לשמור', 'error');
      saveSpotsBtn.disabled = !isDirty();
    });
  });

  listEl.addEventListener('change', function (event) {
    var card = event.target.closest('[data-slug]');
    if (!card) return;
    var workshop = findWorkshop(card.getAttribute('data-slug'));
    if (!workshop) return;

    var spots = event.target.closest('input[data-spots]');
    if (spots) {
      var raw = spots.value.trim();
      if (raw === '') {
        workshop.spots = null;
      } else {
        var n = Number(raw);
        if (!Number.isInteger(n) || n < 0) {
          spots.value = workshop.spots == null ? '' : workshop.spots;
          return;
        }
        workshop.spots = n;
        workshop.registration_full = n === 0;
      }
      render();
      return;
    }

    var flag = event.target.closest('input[data-flag]');
    if (!flag) return;
    workshop[flag.getAttribute('data-flag')] = flag.checked;
    render();
  });

  listEl.addEventListener('click', function (event) {
    var copy = event.target.closest('[data-duplicate]');
    if (copy) {
      var source = findWorkshop(copy.getAttribute('data-duplicate'));
      if (!source) return;

      // Nothing is written yet: the copy is a form, and saving it is what makes
      // it a workshop. That way a duplicate opened by accident costs nothing.
      return openEditor(duplicateOf(source), {
        isNew: true,
        heading: 'עותק של ' + (source.title || source.slug),
        history: 'שכפול הסדנה',
        note: 'זהו עותק של «' + (source.title || source.slug) + '». שמירה תיצור סדנה חדשה ומוסתרת.'
      });
    }

    var button = event.target.closest('[data-edit]');
    if (!button) return;

    var workshop = findWorkshop(button.getAttribute('data-edit'));
    if (workshop) openEditor(workshop);
  });

  if (window.AdminReorder) {
    reorder = AdminReorder.attach(listEl, {
      itemSelector: '.admin-card',
      onChange: function (slugs) {
        workshops = slugs.map(function (slug) { return findWorkshop(slug); }).filter(Boolean);
        syncRanks();
        saveSpotsBtn.disabled = !isDirty();
      }
    });
  }

  editorCancel.addEventListener('click', closeEditor);

  imagePick.addEventListener('click', function () { imageFile.click(); });
  bodyImagePick.addEventListener('click', function () { bodyImageFile.click(); });

  imageFile.addEventListener('change', function () {
    handlePicked(imageFile, function (url) {
      imageInput.value = url;
      record('העלאת תמונה ראשית', '');
    });
  });

  bodyImageFile.addEventListener('change', function () {
    handlePicked(bodyImageFile, function (url) {
      insertAtCaret(bodyInput, '\n\n![](' + url + ')\n\n');
      record('הוספת תמונה לטקסט', '');
    });
  });

  linkPick.addEventListener('click', function () {
    if (linkBox.hidden) openLinkBox();
    else closeLinkBox();
  });

  linkCancel.addEventListener('click', closeLinkBox);
  linkInsert.addEventListener('click', insertLink);

  linkUrlInput.addEventListener('input', function () {
    linkMatches = searchLinks(linkUrlInput.value);
    linkActive = -1;
    renderLinkResults();
  });

  linkUrlInput.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!linkMatches.length) return;
      event.preventDefault();
      var step = event.key === 'ArrowDown' ? 1 : -1;
      linkActive = (linkActive + step + linkMatches.length) % linkMatches.length;
      renderLinkResults();
      return;
    }

    if (event.key === 'Enter') {
      // Enter inside the editor form would otherwise submit and save.
      event.preventDefault();
      if (linkActive >= 0 && linkMatches[linkActive]) chooseLink(linkMatches[linkActive]);
      else insertLink();
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      closeLinkBox();
    }
  });

  linkResults.addEventListener('click', function (event) {
    var button = event.target.closest('[data-link-index]');
    if (!button) return;

    var entry = linkMatches[Number(button.getAttribute('data-link-index'))];
    if (entry) chooseLink(entry);
  });

  linkTextInput.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    insertLink();
  });

  slugInput.addEventListener('input', function () {
    if (slugInput.readOnly) return;
    slugInput.value = slugInput.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
  });

  pricePerSelect.addEventListener('change', syncPricePer);

  spotsInput.addEventListener('input', function () {
    // Zero places and "registration full" are the same fact; keeping them in
    // step here means the preview cannot disagree with what will be saved.
    var raw = String(spotsInput.value || '').trim();
    if (raw === '0') fullInput.checked = true;
    else if (raw !== '' && Number(raw) > 0) fullInput.checked = false;
  });

  addPackBtn.addEventListener('click', function () {
    var count = packsEl.querySelectorAll('.admin-pack').length;
    if (count >= MAX_PACKS) {
      show(editorMessage, 'אפשר עד ' + MAX_PACKS + ' חבילות', 'error');
      return;
    }
    packsEl.insertAdjacentHTML('beforeend', packRowHtml({ places: 1 }, count));
    schedulePreview();
    record('הוספת חבילה', '');
  });

  packsEl.addEventListener('click', function (event) {
    var remove = event.target.closest('[data-remove-pack]');
    if (!remove) return;
    var row = remove.closest('.admin-pack');
    if (row) row.remove();
    renumberPacks();
    schedulePreview();
    record('הסרת חבילה', '');
  });

  /** True for the fields where a keystroke is one of many, not one decision. */
  function isTyping(el) {
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName !== 'INPUT') return false;
    return el.type !== 'checkbox' && el.type !== 'radio' && el.type !== 'file';
  }

  function recordFromEvent(event, typing) {
    var el = event.target;
    if (!el || !el.tagName || el.type === 'file') return;

    var inPack = el.closest && el.closest('.admin-pack');
    var label = inPack
      ? 'חבילות הרשמה'
      : (el.name === 'workshop-filter-month' ? 'חודשי סינון' : FIELD_LABELS[el.id]);
    if (!label) return;

    record(label, typing && isTyping(el) ? (inPack ? 'packs' : el.id) : '');
  }

  editor.addEventListener('input', function (event) {
    schedulePreview();
    recordFromEvent(event, true);
  });

  editor.addEventListener('change', function (event) {
    schedulePreview();
    recordFromEvent(event, false);
  });

  if (filterMonthsAllBtn) {
    filterMonthsAllBtn.addEventListener('click', function () {
      setFilterMonths(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']);
      schedulePreview();
      record('חודשי סינון', '');
    });
  }

  if (filterMonthsClearBtn) {
    filterMonthsClearBtn.addEventListener('click', function () {
      setFilterMonths([]);
      schedulePreview();
      record('חודשי סינון', '');
    });
  }

  if (historyEl) {
    historyEl.addEventListener('click', function (event) {
      var button = event.target.closest('[data-version]');
      if (button) goToVersion(Number(button.getAttribute('data-version')));
    });
  }

  if (undoBtn) undoBtn.addEventListener('click', undo);
  if (redoBtn) redoBtn.addEventListener('click', redo);

  document.addEventListener('keydown', function (event) {
    if (editor.hidden || !(event.ctrlKey || event.metaKey) || event.altKey) return;

    // event.key follows the keyboard layout — on a Hebrew one the Z key types
    // ז — so the shortcut is matched on the physical key instead.
    var key = String(event.key || '').toLowerCase();
    var isUndoKey = event.code === 'KeyZ' || key === 'z' || key === 'ז';
    var isRedoKey = event.code === 'KeyY' || key === 'y' || key === 'ט';
    if (!isUndoKey && !isRedoKey) return;

    event.preventDefault();
    if (isRedoKey || event.shiftKey) redo();
    else undo();
  });

  editor.addEventListener('submit', function (event) {
    event.preventDefault();

    var payload = { action: 'save', workshop: readEditor() };
    if (current) payload.slug = current.slug;

    if (!payload.workshop.title) {
      show(editorMessage, 'צריך שם לסדנה', 'error');
      titleInput.focus();
      return;
    }

    saveBtn.disabled = true;
    show(editorMessage, 'שומרת...', 'info');

    api('POST', payload)
      .then(function (data) {
        return load().then(function () {
          var saved = findWorkshop(data.slug);
          fillEditor(saved, { history: 'נשמר' });
          updatePreview();
          show(editorMessage, savedMessage(data, 'נשמר.'), 'ok');
        });
      })
      .catch(function (error) {
        show(editorMessage, error.message, 'error');
      })
      .then(function () {
        saveBtn.disabled = false;
      });
  });

  editorDelete.addEventListener('click', function () {
    if (!current) return;
    if (!window.confirm(
      'למחוק את "' + current.title + '"? העמוד יירד מהאתר.\n' +
      'לסדנה שכבר התקיימה עדיף «הסתר מהאתר» — כך קישור שנשלח לנרשמת עדיין עובד.'
    )) return;

    editorDelete.disabled = true;
    show(editorMessage, 'מוחקת...', 'info');

    api('POST', { action: 'delete', slug: current.slug })
      .then(function (data) {
        saveHint = savedMessage(data, 'הסדנה נמחקה.');
        return load().then(closeEditor);
      })
      .catch(function (error) {
        show(editorMessage, error.message, 'error');
      })
      .then(function () {
        editorDelete.disabled = false;
      });
  });

  // An existing session skips the password prompt. Login itself is a real
  // form POST so the browser keeps the HttpOnly cookie.
  load().catch(function (error) {
    var login = takeLoginQuery();
    if (!error || error.status === 401) {
      loginForm.hidden = false;
      var message = loginQueryMessage(login);
      if (message) show(loginMessage, message, login.kind === 'ok' ? 'info' : 'error');
      return;
    }
    board.hidden = false;
    loginForm.hidden = true;
    logoutBtn.hidden = false;
    var boardText = (error && error.message) || 'לא הצלחנו לטעון. נסי לרענן.';
    if (login && login.kind === 'ok') boardText = 'התחברת. ' + boardText;
    show(boardMessage, boardText, 'error');
  });
})();
