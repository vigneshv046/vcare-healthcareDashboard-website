/* VCare — portrait photos (real faces, not cartoon avatars) */

const VCareAvatars = (function () {
  const PORTRAITS = [
    'https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1594824476967-48c8b964273f?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1582750433449-648ed127bb54?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&h=150&fit=crop',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&h=150&fit=crop',
  ];

  function hashIndex(str, max) {
    let h = 0;
    const s = String(str || 'user');
    for (let i = 0; i < s.length; i++) h = (h << 5) - h + s.charCodeAt(i);
    return Math.abs(h) % max;
  }

  function getPortraitUrl(record) {
    if (!record) return PORTRAITS[0];
    if (record.photoUrl) return record.photoUrl;
    const seed = record.avatar || record.name || record.username || record.displayName || 'vcare';
    return PORTRAITS[hashIndex(seed, PORTRAITS.length)];
  }

  function photoFieldHtml(id, previewUrl) {
    const src = previewUrl || '';
    return `
      <div class="form-group photo-upload-group">
        <label>Profile photo</label>
        <div class="photo-upload">
          <img class="photo-preview" id="${id}-preview" src="${src || getPortraitUrl({ name: 'preview' })}" alt="" width="72" height="72" />
          <div>
            <input type="file" id="${id}" accept="image/jpeg,image/png,image/webp" />
            <p class="photo-hint">JPG or PNG, max 400 KB. Leave empty for a default portrait.</p>
          </div>
        </div>
      </div>`;
  }

  function bindPhotoPreview(inputId) {
    const input = document.getElementById(inputId);
    const preview = document.getElementById(inputId + '-preview');
    if (!input || !preview) return;
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const dataUrl = await compressImage(file, 400);
        preview.src = dataUrl;
        input.dataset.photoData = dataUrl;
      } catch (err) {
        alert(err.message || 'Could not load image');
        input.value = '';
      }
    });
  }

  function readPhotoInput(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return '';
    return input.dataset.photoData || '';
  }

  function compressImage(file, maxKb) {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) {
        reject(new Error('Please choose an image file'));
        return;
      }
      if (file.size > maxKb * 1024 * 2) {
        reject(new Error('Image is too large. Use a photo under ' + maxKb * 2 + ' KB.'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxSide = 320;
          let w = img.width;
          let h = img.height;
          if (w > maxSide || h > maxSide) {
            if (w > h) {
              h = Math.round((h * maxSide) / w);
              w = maxSide;
            } else {
              w = Math.round((w * maxSide) / h);
              h = maxSide;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          let quality = 0.82;
          let dataUrl = canvas.toDataURL('image/jpeg', quality);
          while (dataUrl.length > maxKb * 1024 * 1.37 && quality > 0.35) {
            quality -= 0.08;
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }
          if (dataUrl.length > maxKb * 1024 * 1.37) {
            reject(new Error('Image still too large after compression. Try a smaller photo.'));
            return;
          }
          resolve(dataUrl);
        };
        img.onerror = () => reject(new Error('Invalid image file'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });
  }

  return {
    getPortraitUrl,
    photoFieldHtml,
    bindPhotoPreview,
    readPhotoInput,
    compressImage,
  };
})();
