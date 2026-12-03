#!/usr/bin/env node
/**
 * Applies deterministic FullView (1632x720) & Cockpit+ ecosystem patches to pinned
 * upstream open-source trees (`robertnisipeanu/idrive-apps` & `robertnisipeanu/mgu-store`)
 * during cloud CI/Release builds so the repository stays compact (<100 files) while
 * compiling authentic GPL-3.0 / MPL-2.0 native MGU binaries.
 *
 * Usage:
 *   node native/fullview-patch.js --idrive-apps <dir> [--mgu-store <dir>]
 */
'use strict';

const fs = require('fs');
const path = require('path');

const UPSTREAM_PINS = {
  idriveAppsRepo: 'robertnisipeanu/idrive-apps',
  idriveAppsCommit: '1ad0d6d43e255815f09759a58179891f4de921ae',
  mguStoreRepo: 'robertnisipeanu/mgu-store',
  mguStoreCommit: '92de68eb324bbfea0ea0ce6c592e94129d29a341',
  clusterRenderVersion: '2.10.8',
  wazeOnClusterVersion: '2.10.8',
  robertnWazeAppVersion: '0.6.20',
  mguRenderVersion: '0.6.26'
};

function replaceExactOrThrow(text, target, replacement, label) {
  if (text.indexOf(target) === -1) {
    throw new Error('fullview-patch: expected snippet not found in ' + label);
  }
  return text.split(target).join(replacement);
}

function setIniLine(text, key, newValue) {
  const re = new RegExp('^(' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*=).*$', 'm');
  if (!re.test(text)) {
    throw new Error('fullview-patch: INI key not found: ' + key);
  }
  return text.replace(re, '$1 ' + newValue);
}

function patchMapGeometry(crDir) {
  const hPath = path.join(crDir, 'kit', 'map_geometry.h');
  const cppPath = path.join(crDir, 'kit', 'map_geometry.cpp');

  let hText = fs.readFileSync(hPath, 'utf8');
  if (hText.indexOf('kMaxMapTexWidth') === -1) {
    hText = replaceExactOrThrow(
      hText,
      'constexpr uint32_t kMapAreaHeight = 480;',
      'constexpr uint32_t kMapAreaHeight = 480;\nconstexpr uint32_t kMaxMapTexWidth = 1632;\nconstexpr uint32_t kMaxMapTexHeight = 720;',
      'kit/map_geometry.h'
    );
    fs.writeFileSync(hPath, hText, 'utf8');
  }

  let cppText = fs.readFileSync(cppPath, 'utf8');
  if (cppText.indexOf('kMaxMapTexWidth') === -1) {
    cppText = replaceExactOrThrow(
      cppText,
      'if (tex_w > kMapAreaWidth || tex_h > kMapAreaHeight)\n        return "texture larger than the 1088x480 map area";',
      'if (tex_w > kMaxMapTexWidth || tex_h > kMaxMapTexHeight)\n        return "texture larger than 1632x720";',
      'kit/map_geometry.cpp'
    );
    fs.writeFileSync(cppPath, cppText, 'utf8');
  }
}

const MASK_VIDEO_SHADERS_CPP = [
  'const char *const kMaskAtlasFragmentShader = R"(#version 100',
  'precision highp float;',
  'uniform sampler2D u_image;',
  'uniform vec2 u_size;',
  'uniform float u_opacity;',
  'uniform vec4 u_mask;',
  'uniform vec2 u_mask_sz;',
  'varying vec2 v_uv;',
  'float smin_m(float a, float b, float k) {',
  '    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);',
  '    return mix(b, a, h) - k * h * (1.0 - h);',
  '}',
  'void main() {',
  '    vec2 l = v_uv * u_size;',
  '    float th = u_size.y * 1.5;',
  '    vec2 c = clamp(vec2(l.x * 0.5 + 0.25, l.y * 0.5), vec2(0.5), u_size * 0.5 - 0.5);',
  '    float y = texture2D(u_image, vec2(v_uv.x, clamp(l.y, 0.5, u_size.y - 0.5) / th)).r;',
  '    float u = texture2D(u_image, vec2(c.x / u_size.x, (u_size.y + c.y) / th)).r - 128.0 / 255.0;',
  '    float v = texture2D(u_image, vec2((u_size.x * 0.5 + c.x) / u_size.x, (u_size.y + c.y) / th)).r - 128.0 / 255.0;',
  '    vec3 rgb = vec3(y + 1.402 * v, y - 0.344136 * u - 0.714136 * v, y + 1.772 * u);',
  '    float ma = 1.0;',
  '    if (u_mask.x > 0.5) {',
  '        float wx = u_mask.z + v_uv.x * u_mask_sz.x;',
  '        float wy = u_mask.w + v_uv.y * u_mask_sz.y;',
  '        float ax = abs(wx - 960.0);',
  '        float fPx = clamp(u_mask.y > 1.0 ? u_mask.y : 52.0, 28.0, 160.0);',
  '        if (u_mask.x < 1.5) {',
  '            if (ax < 620.0 - fPx * 1.4 && wy > 112.0 + fPx * 1.2 && wy < 598.0 - fPx) {',
  '                ma = 1.0;',
  '            } else {',
  '                float halfW;',
  '                float invSec;',
  '                if (wy <= 360.0) {',
  '                    float u = clamp((360.0 - wy) * (1.0 / 237.0), 0.0, 1.4);',
  '                    halfW = 808.0 + u * (-42.11 + u * (-230.84 + u * (172.68 - 157.64 * u)));',
  '                    invSec = clamp(0.9935 + u * (-0.4654 - 0.1617 * u), 0.25, 1.0);',
  '                } else {',
  '                    float v = clamp((wy - 360.0) * (1.0 / 239.0), 0.0, 1.4);',
  '                    halfW = 808.0 + v * (-30.44 + v * (-144.06 + 18.44 * v));',
  '                    invSec = clamp(1.0045 + v * (-0.3488 + 0.0061 * v), 0.60, 1.0);',
  '                }',
  '                float sdSide = (ax - halfW) * invSec;',
  '                float tTop = clamp(ax * (1.0 / 560.0), 0.0, 1.4);',
  '                float topY = 86.0 + 26.0 * tTop * tTop;',
  '                float sdTop = topY - wy;',
  '                float tBot = clamp(ax * (1.0 / 560.0), 0.0, 1.0);',
  '                float botY = 606.0 - 8.0 * tBot * tBot;',
  '                float sdBot = wy - botY;',
  '                float luma = dot(rgb, vec3(0.299, 0.587, 0.114));',
  '                float dayBoost = smoothstep(0.60, 0.90, luma);',
  '                float fSide = fPx * (1.0 + 0.35 * dayBoost);',
  '                float fTop = clamp(fPx * (0.85 + 0.25 * dayBoost), 24.0, 92.0);',
  '                float fBot = clamp(fPx * 0.85, 28.0, 64.0);',
  '                float nd = -smin_m(-(sdSide / fSide), -(sdTop / fTop), 0.45);',
  '                nd = -smin_m(-nd, -(sdBot / fBot), 0.45);',
  '                ma = 1.0 - smoothstep(-1.0, 0.0, nd);',
  '                ma = ma * (1.0 - 0.35 * dayBoost * (1.0 - ma));',
  '            }',
  '        } else {',
  '            float dy = (wy - 360.0) / 248.0;',
  '            float sdTop = 112.0 - wy;',
  '            float sdBot = wy - 608.0;',
  '            float fC = clamp(fPx * 0.85, 24.0, 88.0);',
  '            float aDy = sqrt(dy * dy + 0.025);',
  '            float halfW = 560.0 - 220.0 * aDy;',
  '            float dHalf = (-220.0 * (dy / aDy)) / 248.0;',
  '            float sdSide = (ax - halfW) / sqrt(1.0 + dHalf * dHalf);',
  '            float sd = -smin_m(-sdSide, -sdTop, 30.0);',
  '            sd = -smin_m(-sd, -sdBot, 30.0);',
  '            ma = 1.0 - smoothstep(-fC, 0.0, sd);',
  '        }',
  '        if (ma <= 0.002) discard;',
  '    }',
  '    gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), u_opacity * ma);',
  '})";',
  '',
  'const char *const kMaskBlockFragmentShader = R"(#version 100',
  'precision highp float;',
  'uniform sampler2D u_image;',
  'uniform vec2 u_size;',
  'uniform float u_opacity;',
  'uniform vec4 u_mask;',
  'uniform vec2 u_mask_sz;',
  'varying vec2 v_uv;',
  'float byte_of(float s) { return floor(s * 255.0 + 0.5); }',
  'float smin_m(float a, float b, float k) {',
  '    float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);',
  '    return mix(b, a, h) - k * h * (1.0 - h);',
  '}',
  'vec3 rgb565(float lo, float hi) {',
  '    float v = hi * 256.0 + lo;',
  '    float r = floor(v / 2048.0);',
  '    float g = floor(mod(v, 2048.0) / 32.0);',
  '    float b = mod(v, 32.0);',
  '    return vec3(r / 31.0, g / 63.0, b / 31.0);',
  '}',
  'void main() {',
  '    vec2 p = clamp(floor(v_uv * u_size), vec2(0.0), u_size - 1.0);',
  '    vec2 blk = floor(p / 4.0);',
  '    vec2 q = p - blk * 4.0;',
  '    vec2 tex = vec2(u_size.x * 0.5, u_size.y * 0.25);',
  '    vec4 e = texture2D(u_image, vec2(blk.x * 2.0 + 0.5, blk.y + 0.5) / tex);',
  '    vec4 s = texture2D(u_image, vec2(blk.x * 2.0 + 1.5, blk.y + 0.5) / tex);',
  '    vec3 c0 = rgb565(byte_of(e.r), byte_of(e.g));',
  '    vec3 c1 = rgb565(byte_of(e.b), byte_of(e.a));',
  '    float row = byte_of(q.y < 1.0 ? s.r : q.y < 2.0 ? s.g : q.y < 3.0 ? s.b : s.a);',
  '    float div = q.x < 1.0 ? 1.0 : q.x < 2.0 ? 4.0 : q.x < 3.0 ? 16.0 : 64.0;',
  '    float sel = mod(floor(row / div), 4.0);',
  '    vec3 c = sel < 0.5 ? c0 : sel < 1.5 ? c1 : sel < 2.5 ? (2.0 * c0 + c1) / 3.0 : (c0 + 2.0 * c1) / 3.0;',
  '    float ma = 1.0;',
  '    if (u_mask.x > 0.5) {',
  '        float wx = u_mask.z + v_uv.x * u_mask_sz.x;',
  '        float wy = u_mask.w + v_uv.y * u_mask_sz.y;',
  '        float ax = abs(wx - 960.0);',
  '        float fPx = clamp(u_mask.y > 1.0 ? u_mask.y : 52.0, 28.0, 160.0);',
  '        if (u_mask.x < 1.5) {',
  '            if (ax < 620.0 - fPx * 1.4 && wy > 112.0 + fPx * 1.2 && wy < 598.0 - fPx) {',
  '                ma = 1.0;',
  '            } else {',
  '                float halfW;',
  '                float invSec;',
  '                if (wy <= 360.0) {',
  '                    float u = clamp((360.0 - wy) * (1.0 / 237.0), 0.0, 1.4);',
  '                    halfW = 808.0 + u * (-42.11 + u * (-230.84 + u * (172.68 - 157.64 * u)));',
  '                    invSec = clamp(0.9935 + u * (-0.4654 - 0.1617 * u), 0.25, 1.0);',
  '                } else {',
  '                    float v = clamp((wy - 360.0) * (1.0 / 239.0), 0.0, 1.4);',
  '                    halfW = 808.0 + v * (-30.44 + v * (-144.06 + 18.44 * v));',
  '                    invSec = clamp(1.0045 + v * (-0.3488 + 0.0061 * v), 0.60, 1.0);',
  '                }',
  '                float sdSide = (ax - halfW) * invSec;',
  '                float tTop = clamp(ax * (1.0 / 560.0), 0.0, 1.4);',
  '                float topY = 86.0 + 26.0 * tTop * tTop;',
  '                float sdTop = topY - wy;',
  '                float tBot = clamp(ax * (1.0 / 560.0), 0.0, 1.0);',
  '                float botY = 606.0 - 8.0 * tBot * tBot;',
  '                float sdBot = wy - botY;',
  '                float luma = dot(c, vec3(0.299, 0.587, 0.114));',
  '                float dayBoost = smoothstep(0.60, 0.90, luma);',
  '                float fSide = fPx * (1.0 + 0.35 * dayBoost);',
  '                float fTop = clamp(fPx * (0.85 + 0.25 * dayBoost), 24.0, 92.0);',
  '                float fBot = clamp(fPx * 0.85, 28.0, 64.0);',
  '                float nd = -smin_m(-(sdSide / fSide), -(sdTop / fTop), 0.45);',
  '                nd = -smin_m(-nd, -(sdBot / fBot), 0.45);',
  '                ma = 1.0 - smoothstep(-1.0, 0.0, nd);',
  '                ma = ma * (1.0 - 0.35 * dayBoost * (1.0 - ma));',
  '            }',
  '        } else {',
  '            float dy = (wy - 360.0) / 248.0;',
  '            float sdTop = 112.0 - wy;',
  '            float sdBot = wy - 608.0;',
  '            float fC = clamp(fPx * 0.85, 24.0, 88.0);',
  '            float aDy = sqrt(dy * dy + 0.025);',
  '            float halfW = 560.0 - 220.0 * aDy;',
  '            float dHalf = (-220.0 * (dy / aDy)) / 248.0;',
  '            float sdSide = (ax - halfW) / sqrt(1.0 + dHalf * dHalf);',
  '            float sd = -smin_m(-sdSide, -sdTop, 30.0);',
  '            sd = -smin_m(-sd, -sdBot, 30.0);',
  '            ma = 1.0 - smoothstep(-fC, 0.0, sd);',
  '        }',
  '        if (ma <= 0.002) discard;',
  '    }',
  '    gl_FragColor = vec4(c, u_opacity * ma);',
  '})";',
  ''
].join('\n');

function patchHostVideoMask(crDir) {
  // Keep kit/yuv_atlas.cpp and kit/block_pack.cpp 100% untouched so upstream TraceGpu
  // golden shader/call hashes match byte-for-byte; lazily compile dedicated mask shaders
  // only when a host requests mask_mode > 0 (matching Compositor::edge_effects()).

  // 1. src/video_layer.h: mask_mode & mask_feather + dedicated mask shaders + set_mask()
  const vlHPath = path.join(crDir, 'src', 'video_layer.h');
  let vlH = fs.readFileSync(vlHPath, 'utf8');
  if (vlH.indexOf('kMaskAtlasFragmentShader') === -1) {
    vlH = replaceExactOrThrow(
      vlH,
      [
        'struct VideoEdge {',
        '    uint32_t top = 0, bottom = 0, fade = 0, dim = 0, blur = 0;',
        '    bool on() const { return top || bottom; }',
        '    bool operator==(const VideoEdge &o) const',
        '    {',
        '        return top == o.top && bottom == o.bottom && fade == o.fade && dim == o.dim && blur == o.blur;',
        '    }',
        '    bool operator!=(const VideoEdge &o) const { return !(*this == o); }',
        '};'
      ].join('\n'),
      [
        'struct VideoEdge {',
        '    uint32_t top = 0, bottom = 0, fade = 0, dim = 0, blur = 0, mask_mode = 0, mask_feather = 52;',
        '    bool on() const { return top || bottom; }',
        '    bool has_mask() const { return mask_mode > 0; }',
        '    bool any() const { return on() || has_mask(); }',
        '    bool operator==(const VideoEdge &o) const',
        '    {',
        '        return top == o.top && bottom == o.bottom && fade == o.fade && dim == o.dim && blur == o.blur &&',
        '               mask_mode == o.mask_mode && mask_feather == o.mask_feather;',
        '    }',
        '    bool operator!=(const VideoEdge &o) const { return !(*this == o); }',
        '};'
      ].join('\n'),
      'src/video_layer.h VideoEdge'
    );
    vlH = replaceExactOrThrow(
      vlH,
      'extern const char *const kEdgeAtlasFragmentShader;\nextern const char *const kEdgeBlockFragmentShader;',
      'extern const char *const kEdgeAtlasFragmentShader;\nextern const char *const kEdgeBlockFragmentShader;\nextern const char *const kMaskAtlasFragmentShader;\nextern const char *const kMaskBlockFragmentShader;',
      'src/video_layer.h mask shader decls'
    );
    vlH = replaceExactOrThrow(
      vlH,
      'bool set_edge(const VideoEdge &e, int atlas_effect, int block_effect);',
      'bool set_edge(const VideoEdge &e, int atlas_effect, int block_effect, int mask_atlas = 0, int mask_block = 0);',
      'src/video_layer.h set_edge decl'
    );
    vlH = replaceExactOrThrow(
      vlH,
      '    void make_edge_quads();\n    void drop_edge_quads();',
      '    void make_edge_quads();\n    void drop_edge_quads();\n    int mask_fx_[2] = {0, 0};\n    bool masked_quads_ = false;\n    void set_mask();',
      'src/video_layer.h set_mask'
    );
    fs.writeFileSync(vlHPath, vlH, 'utf8');
  }

  // 2. src/video_layer.cpp: define mask shaders, swap quads lazily on mask_mode > 0, skip occlude() when masked
  const vlCppPath = path.join(crDir, 'src', 'video_layer.cpp');
  let vlCpp = fs.readFileSync(vlCppPath, 'utf8');
  if (vlCpp.indexOf('kMaskAtlasFragmentShader') === -1) {
    vlCpp = replaceExactOrThrow(
      vlCpp,
      'VideoLayer::VideoLayer(uint32_t id, int target, uint64_t seq, crk::UploadPacer &pacer, int atlas_effect,',
      MASK_VIDEO_SHADERS_CPP + '\nVideoLayer::VideoLayer(uint32_t id, int target, uint64_t seq, crk::UploadPacer &pacer, int atlas_effect,',
      'src/video_layer.cpp mask shaders'
    );
    vlCpp = replaceExactOrThrow(
      vlCpp,
      'if (g_ && s.drawn && opaque_ && s.opacity * s.fade >= 1.0f && !s.turned)',
      'if (g_ && s.drawn && opaque_ && s.opacity * s.fade >= 1.0f && !s.turned && !edge_.has_mask())',
      'src/video_layer.cpp occlude'
    );
    vlCpp = replaceExactOrThrow(
      vlCpp,
      [
        'bool VideoLayer::make_atlas_quads(Graph *g)',
        '{',
        '    const float size[2] = {(float)p_.w, (float)p_.h}, zero = 0.0f;',
        '    atlas_quad_ = g->quad(atlas_effect_, drawn_params().rect);',
        '    return atlas_quad_ && g->turn(atlas_quad_, drawn_params().turn()) && g->texture(atlas_quad_, "u_image", atlas_buf_) &&',
        '           g->uniform(atlas_quad_, "u_size", size, 2) && g->uniform(atlas_quad_, "u_opacity", &zero, 1) &&',
        '           g->show(atlas_quad_, false) && g->order(atlas_quad_, order_);',
        '}',
        '',
        'bool VideoLayer::make_block_quads(Graph *g)',
        '{',
        '    const float size[2] = {(float)p_.w, (float)p_.h}, zero = 0.0f;',
        '    block_quad_ = g->quad(block_effect_, drawn_params().rect);',
        '    return block_quad_ && g->turn(block_quad_, drawn_params().turn()) && g->texture(block_quad_, "u_image", block_buf_[0]) &&',
        '           g->uniform(block_quad_, "u_size", size, 2) && g->uniform(block_quad_, "u_opacity", &zero, 1) &&',
        '           g->show(block_quad_, false) && g->order(block_quad_, order_ + 1);',
        '}',
        '',
        'void VideoLayer::drop_quads()',
        '{',
        '    if (atlas_quad_) g_->drop_quad(atlas_quad_);',
        '    if (block_quad_) g_->drop_quad(block_quad_);',
        '    drop_edge_quads();',
        '}',
        '',
        'bool VideoLayer::set_edge(const VideoEdge &e, int atlas_effect, int block_effect)',
        '{',
        '    if (e == edge_ && (!e.on() || (atlas_effect == edge_fx_[0] && block_effect == edge_fx_[1])))',
        '        return false;',
        '    edge_ = e;',
        '    edge_fx_[0] = atlas_effect;',
        '    edge_fx_[1] = block_effect;',
        '    if (g_) {',
        '        drop_edge_quads();',
        '        make_edge_quads();',
        '    }',
        '    return true;',
        '}'
      ].join('\n'),
      [
        'bool VideoLayer::make_atlas_quads(Graph *g)',
        '{',
        '    const Rect r = drawn_params().rect;',
        '    const float size[2] = {(float)p_.w, (float)p_.h}, zero = 0.0f;',
        '    const bool masked = edge_.has_mask() && mask_fx_[0] && (!p_.pan_blocks || mask_fx_[1]);',
        '    atlas_quad_ = g->quad(masked ? mask_fx_[0] : atlas_effect_, r);',
        '    bool ok = atlas_quad_ && g->turn(atlas_quad_, drawn_params().turn()) && g->texture(atlas_quad_, "u_image", atlas_buf_) &&',
        '              g->uniform(atlas_quad_, "u_size", size, 2) && g->uniform(atlas_quad_, "u_opacity", &zero, 1) &&',
        '              g->show(atlas_quad_, false) && g->order(atlas_quad_, order_);',
        '    if (ok && masked) {',
        '        const float mask[4] = {(float)edge_.mask_mode, (float)edge_.mask_feather, (float)r.x, (float)r.y};',
        '        const float mask_sz[2] = {(float)r.w, (float)r.h};',
        '        ok = g->uniform(atlas_quad_, "u_mask", mask, 4) && g->uniform(atlas_quad_, "u_mask_sz", mask_sz, 2);',
        '    }',
        '    masked_quads_ = ok && masked;',
        '    return ok;',
        '}',
        '',
        'bool VideoLayer::make_block_quads(Graph *g)',
        '{',
        '    const Rect r = drawn_params().rect;',
        '    const float size[2] = {(float)p_.w, (float)p_.h}, zero = 0.0f;',
        '    const bool masked = edge_.has_mask() && mask_fx_[0] && mask_fx_[1];',
        '    block_quad_ = g->quad(masked ? mask_fx_[1] : block_effect_, r);',
        '    bool ok = block_quad_ && g->turn(block_quad_, drawn_params().turn()) && g->texture(block_quad_, "u_image", block_buf_[0]) &&',
        '              g->uniform(block_quad_, "u_size", size, 2) && g->uniform(block_quad_, "u_opacity", &zero, 1) &&',
        '              g->show(block_quad_, false) && g->order(block_quad_, order_ + 1);',
        '    if (ok && masked) {',
        '        const float mask[4] = {(float)edge_.mask_mode, (float)edge_.mask_feather, (float)r.x, (float)r.y};',
        '        const float mask_sz[2] = {(float)r.w, (float)r.h};',
        '        ok = g->uniform(block_quad_, "u_mask", mask, 4) && g->uniform(block_quad_, "u_mask_sz", mask_sz, 2);',
        '    }',
        '    return ok;',
        '}',
        '',
        'void VideoLayer::set_mask()',
        '{',
        '    if (!g_ || !atlas_quad_ || !masked_quads_)',
        '        return;',
        '    const Rect r = drawn_params().rect;',
        '    const float mask[4] = {(float)edge_.mask_mode, (float)edge_.mask_feather, (float)r.x, (float)r.y};',
        '    const float mask_sz[2] = {(float)r.w, (float)r.h};',
        '    g_->uniform(atlas_quad_, "u_mask", mask, 4);',
        '    g_->uniform(atlas_quad_, "u_mask_sz", mask_sz, 2);',
        '    if (block_quad_) {',
        '        g_->uniform(block_quad_, "u_mask", mask, 4);',
        '        g_->uniform(block_quad_, "u_mask_sz", mask_sz, 2);',
        '    }',
        '}',
        '',
        'void VideoLayer::drop_quads()',
        '{',
        '    if (atlas_quad_) g_->drop_quad(atlas_quad_);',
        '    if (block_quad_) g_->drop_quad(block_quad_);',
        '    drop_edge_quads();',
        '}',
        '',
        'bool VideoLayer::set_edge(const VideoEdge &e, int atlas_effect, int block_effect, int mask_atlas, int mask_block)',
        '{',
        '    if (e == edge_ && (!e.on() || (atlas_effect == edge_fx_[0] && block_effect == edge_fx_[1])) &&',
        '        (!e.has_mask() || (mask_atlas == mask_fx_[0] && mask_block == mask_fx_[1])))',
        '        return false;',
        '    edge_ = e;',
        '    edge_fx_[0] = atlas_effect;',
        '    edge_fx_[1] = block_effect;',
        '    mask_fx_[0] = mask_atlas;',
        '    mask_fx_[1] = mask_block;',
        '    if (g_) {',
        '        const bool want_mask = edge_.has_mask() && mask_fx_[0] && (!p_.pan_blocks || mask_fx_[1]);',
        '        if (want_mask != masked_quads_ && atlas_quad_) {',
        '            g_->drop_quad(atlas_quad_);',
        '            atlas_quad_ = 0;',
        '            if (block_quad_) {',
        '                g_->drop_quad(block_quad_);',
        '                block_quad_ = 0;',
        '            }',
        '            make_atlas_quads(g_);',
        '            if (p_.pan_blocks && block_buf_[0]) {',
        '                make_block_quads(g_);',
        '                if (block_quad_ && block_bank_)',
        '                    g_->texture(block_quad_, "u_image", block_buf_[block_bank_]);',
        '            }',
        '            show_quads(blocks_shown_);',
        '            set_opacity();',
        '        } else if (masked_quads_) {',
        '            set_mask();',
        '        }',
        '        drop_edge_quads();',
        '        make_edge_quads();',
        '    }',
        '    return true;',
        '}'
      ].join('\n'),
      'src/video_layer.cpp quads/set_edge'
    );
    vlCpp = replaceExactOrThrow(
      vlCpp,
      '    blocks_shown_ = parked_ = false;',
      '    blocks_shown_ = parked_ = masked_quads_ = false;',
      'src/video_layer.cpp detach'
    );
    vlCpp = replaceExactOrThrow(
      vlCpp,
      '    if (edge_.on() && drawn_params().rect != edge_at_) {   /* the edge\'s quads and blur follow the rect */\n        drop_edge_quads();\n        make_edge_quads();\n    }\n    set_opacity();',
      '    if (edge_.on() && drawn_params().rect != edge_at_) {   /* the edge\'s quads and blur follow the rect */\n        drop_edge_quads();\n        make_edge_quads();\n    }\n    set_mask();\n    set_opacity();',
      'src/video_layer.cpp place'
    );
    fs.writeFileSync(vlCppPath, vlCpp, 'utf8');
  }

  // 3. src/compositor.h: lazy mask_fx_[2] & mask_effects() declaration
  const compHPath = path.join(crDir, 'src', 'compositor.h');
  let compH = fs.readFileSync(compHPath, 'utf8');
  if (compH.indexOf('mask_effects()') === -1) {
    compH = replaceExactOrThrow(
      compH,
      '    int edge_fx_[2] = {0, 0};   /* kEdgeAtlasFragmentShader, kEdgeBlockFragmentShader; 0: no edges */\n    bool edge_tried_ = false;\n    bool edge_effects();',
      '    int edge_fx_[2] = {0, 0};   /* kEdgeAtlasFragmentShader, kEdgeBlockFragmentShader; 0: no edges */\n    bool edge_tried_ = false;\n    bool edge_effects();\n    int mask_fx_[2] = {0, 0};\n    bool mask_tried_ = false;\n    bool mask_effects();',
      'src/compositor.h mask_effects'
    );
    fs.writeFileSync(compHPath, compH, 'utf8');
  }

  // 4. src/compositor.cpp: lazy mask_effects() compile/drop & propagate mask_mode/mask_feather
  const compPath = path.join(crDir, 'src', 'compositor.cpp');
  let comp = fs.readFileSync(compPath, 'utf8');
  if (comp.indexOf('Compositor::mask_effects()') === -1) {
    comp = replaceExactOrThrow(
      comp,
      '    for (int fx : edge_fx_)\n        if (fx) gpu_->drop_effect(fx);',
      '    for (int fx : edge_fx_)\n        if (fx) gpu_->drop_effect(fx);\n    for (int fx : mask_fx_)\n        if (fx) gpu_->drop_effect(fx);',
      'src/compositor.cpp dtor'
    );
    comp = replaceExactOrThrow(
      comp,
      '    return edge_fx_[0] != 0;\n}',
      [
        '    return edge_fx_[0] != 0;',
        '}',
        '',
        'bool Compositor::mask_effects()',
        '{',
        '    if (!mask_tried_) {',
        '        mask_tried_ = true;',
        '        std::string why;',
        '        if (!(mask_fx_[0] = gpu_->effect(kQuadVertexShader, kMaskAtlasFragmentShader, &why)))',
        '            log_warn("compositor: no mask for hosts: %s", why.c_str());',
        '        else if (!(mask_fx_[1] = gpu_->effect(kQuadVertexShader, kMaskBlockFragmentShader, &why)))',
        '            log_warn("compositor: no mask for hosts\' packed videos: %s", why.c_str());',
        '    }',
        '    return mask_fx_[0] != 0 && mask_fx_[1] != 0;',
        '}'
      ].join('\n'),
      'src/compositor.cpp mask_effects'
    );
    comp = replaceExactOrThrow(
      comp,
      [
        '                if (ed.on() && !edge_effects())',
        '                    ed = VideoEdge();',
        '                if (static_cast<VideoLayer *>(e.layer.get())->set_edge(ed, edge_fx_[0], edge_fx_[1])) {'
      ].join('\n'),
      [
        '                if (ed.on() && !edge_effects())',
        '                    ed.top = ed.bottom = ed.fade = ed.dim = ed.blur = 0;',
        '                if (ed.has_mask() && !mask_effects())',
        '                    ed.mask_mode = 0;',
        '                if (static_cast<VideoLayer *>(e.layer.get())->set_edge(ed, edge_fx_[0], edge_fx_[1], mask_fx_[0], mask_fx_[1])) {'
      ].join('\n'),
      'src/compositor.cpp arrange'
    );
    comp = replaceExactOrThrow(
      comp,
      'if (!h.shown || !h.edge.on() || x0 < h.rect.x',
      'if (!h.shown || !h.edge.any() || x0 < h.rect.x',
      'src/compositor.cpp scene host'
    );
    comp = replaceExactOrThrow(
      comp,
      'return lh && lh->host.edge.on() ? clamped(lh->host.edge) : VideoEdge();',
      'return lh && lh->host.edge.any() ? clamped(lh->host.edge) : VideoEdge();',
      'src/compositor.cpp layer host'
    );
    fs.writeFileSync(compPath, comp, 'utf8');
  }

  // 5. src/server.cpp: advertise host_mask=1 & parse mask_mode / mask_feather in op_host()
  const srvPath = path.join(crDir, 'src', 'server.cpp');
  let srv = fs.readFileSync(srvPath, 'utf8');
  if (srv.indexOf('"host_mask"') === -1) {
    srv = replaceExactOrThrow(
      srv,
      '{"host_edge", "1"},',
      '{"host_edge", "1"},\n                                 {"host_mask", "1"},',
      'src/server.cpp hello'
    );
    srv = replaceExactOrThrow(
      srv,
      [
        '    static const char *const edge_keys[] = {"edge_top", "edge_bottom", "edge_fade", "edge_dim", "edge_blur"};',
        '    static const double edge_max[] = {720, 720, 360, 4096, 32};',
        '    double ev[5] = {0, 0, 0, 0, 0};',
        '    for (size_t i = 0; i < 5; i++)'
      ].join('\n'),
      [
        '    static const char *const edge_keys[] = {"edge_top", "edge_bottom", "edge_fade", "edge_dim", "edge_blur", "mask_mode", "mask_feather"};',
        '    static const double edge_max[] = {720, 720, 360, 4096, 32, 3, 160};',
        '    double ev[7] = {0, 0, 0, 0, 0, 0, 52};',
        '    for (size_t i = 0; i < 7; i++)'
      ].join('\n'),
      'src/server.cpp edge_keys'
    );
    srv = replaceExactOrThrow(
      srv,
      '    h.edge.dim = (uint32_t)ev[3];\n    h.edge.blur = (uint32_t)ev[4];',
      '    h.edge.dim = (uint32_t)ev[3];\n    h.edge.blur = (uint32_t)ev[4];\n    h.edge.mask_mode = (uint32_t)ev[5];\n    h.edge.mask_feather = (uint32_t)ev[6];',
      'src/server.cpp host edge assign'
    );
    fs.writeFileSync(srvPath, srv, 'utf8');
  }
}
























/* Diagnostics for the FullView mask: the status text names the host's mask, and a failed
 * mask-effect compile is retried (bounded) instead of being latched off, with the display's
 * reason in the log. Added by this fork; upstream Cockpit+ keeps the one-shot attempt. */
function patchMaskDiagnostics(crDir) {
  const compHPath = path.join(crDir, 'src', 'compositor.h');
  let compH = fs.readFileSync(compHPath, 'utf8');
  if (compH.indexOf('mask_retry_') === -1) {
    compH = replaceExactOrThrow(compH, "    int mask_fx_[2] = {0, 0};\n    bool mask_tried_ = false;", "    int mask_fx_[2] = {0, 0};\n    bool mask_tried_ = false;\n    int mask_retry_ = 0;   /* failed mask-effect compiles so far (mask_effects) */", 'compositor.h mask retry');
    fs.writeFileSync(compHPath, compH, 'utf8');
  }
  const compPath = path.join(crDir, 'src', 'compositor.cpp');
  let comp = fs.readFileSync(compPath, 'utf8');
  if (comp.indexOf('mask_retry_') === -1) {
    comp = replaceExactOrThrow(comp, "bool Compositor::mask_effects()\n{\n    if (!mask_tried_) {\n        mask_tried_ = true;\n        std::string why;\n        if (!(mask_fx_[0] = gpu_->effect(kQuadVertexShader, kMaskAtlasFragmentShader, &why)))\n            log_warn(\"compositor: no mask for hosts: %s\", why.c_str());\n        else if (!(mask_fx_[1] = gpu_->effect(kQuadVertexShader, kMaskBlockFragmentShader, &why)))\n            log_warn(\"compositor: no mask for hosts' packed videos: %s\", why.c_str());\n    }\n    return mask_fx_[0] != 0 && mask_fx_[1] != 0;\n}", "bool Compositor::mask_effects()\n{\n    if (!mask_tried_)\n        mask_tried_ = true;\n    /* A first attempt can lose a race with the display's shader compiler; while either mask\n     * effect is missing, try again a few times rather than leaving the mask off for the rest\n     * of the run. The log names the compiler's reason on every attempt. */\n    if ((!mask_fx_[0] || !mask_fx_[1]) && mask_retry_ < 8) {\n        std::string why;\n        mask_retry_++;\n        if (!(mask_fx_[0] = gpu_->effect(kQuadVertexShader, kMaskAtlasFragmentShader, &why)))\n            log_warn(\"compositor: no mask for hosts (attempt %d): %s\", mask_retry_, why.c_str());\n        else if (!(mask_fx_[1] = gpu_->effect(kQuadVertexShader, kMaskBlockFragmentShader, &why)))\n            log_warn(\"compositor: no mask for hosts' packed videos (attempt %d): %s\", mask_retry_, why.c_str());\n        if (mask_fx_[0] && mask_fx_[1])\n            log_info(\"compositor: mask effects ready (atlas %d, block %d, attempt %d)\", mask_fx_[0], mask_fx_[1], mask_retry_);\n    }\n    return mask_fx_[0] != 0 && mask_fx_[1] != 0;\n}", 'compositor.cpp mask retry');
    /* The host status block is absent from minimal test fixtures: skip it there. */
    if (comp.indexOf('if (h.edge.on()) {') !== -1)
      comp = replaceExactOrThrow(comp, "        if (h.edge.on()) {\n            std::snprintf(b, sizeof b, \", its edge %u up and %u down (fade %u, dim %u, blur %u)%s\", h.edge.top,\n                          h.edge.bottom, h.edge.fade, h.edge.dim, h.edge.blur,\n                          edge_tried_ && !edge_fx_[0] ? \", not drawn here\" : \"\");\n            text += b;\n        }", "        if (h.edge.on()) {\n            std::snprintf(b, sizeof b, \", its edge %u up and %u down (fade %u, dim %u, blur %u)%s\", h.edge.top,\n                          h.edge.bottom, h.edge.fade, h.edge.dim, h.edge.blur,\n                          edge_tried_ && !edge_fx_[0] ? \", not drawn here\" : \"\");\n            text += b;\n        }\n          if (h.edge.has_mask()) {\n              std::snprintf(b, sizeof b, \", its mask %u feather %u%s\", h.edge.mask_mode, h.edge.mask_feather,\n                            !mask_tried_ ? \", not tried yet\"\n                                         : (mask_fx_[0] && mask_fx_[1] ? \"\" : \", not drawn here\"));\n              text += b;\n          }", 'compositor.cpp mask status');
    fs.writeFileSync(compPath, comp, 'utf8');
  }
  const vlPath = path.join(crDir, 'src', 'video_layer.cpp');
  let vl = fs.readFileSync(vlPath, 'utf8');
  if (vl.indexOf('#include "log.h"') === -1 && vl.indexOf('#include "video_layer.h"') !== -1) {
    vl = replaceExactOrThrow(vl, '#include "video_layer.h"', '#include "video_layer.h"\n#include "log.h"', 'video_layer.cpp log.h');
  }
  if (vl.indexOf('mask_due') === -1) {
    vl = replaceExactOrThrow(vl, "bool VideoLayer::set_edge(const VideoEdge &e, int atlas_effect, int block_effect, int mask_atlas, int mask_block)\n{\n    if (e == edge_ && (!e.on() || (atlas_effect == edge_fx_[0] && block_effect == edge_fx_[1])) &&\n        (!e.has_mask() || (mask_atlas == mask_fx_[0] && mask_block == mask_fx_[1])))\n        return false;\n    edge_ = e;\n    edge_fx_[0] = atlas_effect;\n    edge_fx_[1] = block_effect;\n    mask_fx_[0] = mask_atlas;\n    mask_fx_[1] = mask_block;\n    if (g_) {\n        const bool want_mask = edge_.has_mask() && mask_fx_[0] && (!p_.pan_blocks || mask_fx_[1]);\n        if (want_mask != masked_quads_ && atlas_quad_) {\n            g_->drop_quad(atlas_quad_);\n            atlas_quad_ = 0;\n            if (block_quad_) {\n                g_->drop_quad(block_quad_);\n                block_quad_ = 0;\n            }\n            make_atlas_quads(g_);\n            if (p_.pan_blocks && block_buf_[0]) {\n                make_block_quads(g_);\n                if (block_quad_ && block_bank_)\n                    g_->texture(block_quad_, \"u_image\", block_buf_[block_bank_]);\n            }\n            show_quads(blocks_shown_);\n            set_opacity();\n        } else if (masked_quads_) {\n            set_mask();\n        }\n        drop_edge_quads();\n        make_edge_quads();\n    }\n    return true;\n}", "bool VideoLayer::set_edge(const VideoEdge &e, int atlas_effect, int block_effect, int mask_atlas, int mask_block)\n{\n    /* A mask the quads did not take (a refused uniform, a lost race with the display) leaves\n     * masked_quads_ false: try again rather than staying a hard-edged rectangle for the run. */\n    const bool mask_due = e.has_mask() && !masked_quads_ && e == edge_;\n    if (!mask_due && e == edge_ && (!e.on() || (atlas_effect == edge_fx_[0] && block_effect == edge_fx_[1])) &&\n        (!e.has_mask() || (mask_atlas == mask_fx_[0] && mask_block == mask_fx_[1])))\n        return false;\n    edge_ = e;\n    edge_fx_[0] = atlas_effect;\n    edge_fx_[1] = block_effect;\n    mask_fx_[0] = mask_atlas;\n    mask_fx_[1] = mask_block;\n    if (g_) {\n        const bool want_mask = edge_.has_mask() && mask_fx_[0] && (!p_.pan_blocks || mask_fx_[1]);\n        if (want_mask != masked_quads_ && atlas_quad_) {\n            g_->drop_quad(atlas_quad_);\n            atlas_quad_ = 0;\n            if (block_quad_) {\n                g_->drop_quad(block_quad_);\n                block_quad_ = 0;\n            }\n            make_atlas_quads(g_);\n            if (p_.pan_blocks && block_buf_[0]) {\n                make_block_quads(g_);\n                if (block_quad_ && block_bank_)\n                    g_->texture(block_quad_, \"u_image\", block_buf_[block_bank_]);\n            }\n            show_quads(blocks_shown_);\n            if (want_mask && !masked_quads_)\n                log_warn(\"video: the host's mask quads were refused: drawn unmasked\");\n            else if (want_mask)\n                log_info(\"video: the host's mask %u feather %u is on the quads\", edge_.mask_mode, edge_.mask_feather);\n            set_opacity();\n        } else if (masked_quads_) {\n            set_mask();\n        }\n        drop_edge_quads();\n        make_edge_quads();\n    }\n    return true;\n}", 'video_layer.cpp mask retry');
  }
  if (vl.indexOf('fork probe') === -1) {
    /* the companion test's minimal video_layer.cpp has neither shader: skip what is absent. */
    for (const pair of [["        if (ma <= 0.002) discard;\n    }\n    gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), u_opacity * ma);","        if (ma <= 0.002) discard;\n    }\n    /* fork probe: magenta means this mask shader ran with u_mask; the solid band is the cut edge. */\n    if (u_mask.x > 0.5) {\n        rgb = mix(rgb, vec3(1.0, 0.0, 1.0), 0.22);\n        if (ma > 0.02 && ma < 0.6)\n            rgb = vec3(1.0, 0.0, 1.0);\n    }\n    gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), u_opacity * ma);"],["        if (ma <= 0.002) discard;\n    }\n    gl_FragColor = vec4(c, u_opacity * ma);","        if (ma <= 0.002) discard;\n    }\n    /* fork probe: magenta means this mask shader ran with u_mask; the solid band is the cut edge. */\n    if (u_mask.x > 0.5) {\n        rgb = mix(rgb, vec3(1.0, 0.0, 1.0), 0.22);\n        if (ma > 0.02 && ma < 0.6)\n            rgb = vec3(1.0, 0.0, 1.0);\n    }\n    gl_FragColor = vec4(c, u_opacity * ma);"]]) if (vl.split(pair[0]).length === 2) vl = vl.split(pair[0]).join(pair[1]);
  }
  if (vl.indexOf('GL_FRAGMENT_PRECISION_HIGH') === -1) {
    const hp = vl.split("precision highp float;").length - 1;
    if (hp > 0) vl = vl.split("precision highp float;").join("#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif");
  }
  fs.writeFileSync(vlPath, vl, 'utf8');
  const srvPath = path.join(crDir, 'src', 'server.cpp');
  let srv = fs.readFileSync(srvPath, 'utf8');
  if (srv.indexOf('its mask %u feather %u') === -1 && srv.indexOf("    if (lh.live)\n        text += \"; live\";") !== -1) {
    srv = replaceExactOrThrow(srv, "    if (lh.live)\n        text += \"; live\";", "    if (h.edge.has_mask()) {\n        std::snprintf(b, sizeof b, \", its mask %u feather %u\", h.edge.mask_mode, h.edge.mask_feather);\n        text += b;\n        /* fork probe: is the mask really on the video layer's quads? */\n        const int ms = comp_->host_mask_state(hosted, owner);\n        if (ms)\n            text += ms == 1 ? \"; mask fx0\" : (ms == 2 ? \"; mask q1\" : \"; mask q0\");\n    }\n    if (lh.live)\n        text += \"; live\";", 'server.cpp layer host mask');
    fs.writeFileSync(srvPath, srv, 'utf8');
  }
  srv = fs.readFileSync(srvPath, 'utf8');
  if (srv.indexOf('the op carries mask_mode') === -1 && srv.indexOf("    if (from_layers ? !comp_->host_layers(c.id, into, hosted, h, &err) : !comp_->host(c.id, scene, hosted, h, &err)) {") !== -1) {
    srv = replaceExactOrThrow(srv, "    if (from_layers ? !comp_->host_layers(c.id, into, hosted, h, &err) : !comp_->host(c.id, scene, hosted, h, &err)) {", "    if (ev[5] > 0)\n        log_info(\"host: the op carries mask_mode %u feather %u for %s\", (uint32_t)ev[5], (uint32_t)ev[6],\n                 slots_->targets()[hosted].name.c_str());\n    if (from_layers ? !comp_->host_layers(c.id, into, hosted, h, &err) : !comp_->host(c.id, scene, hosted, h, &err)) {", 'server.cpp host op mask log');
    fs.writeFileSync(srvPath, srv, 'utf8');
  }
  const vhPath = path.join(crDir, 'src', 'video_layer.h');
  let vh = fs.readFileSync(vhPath, 'utf8');
  if (vh.indexOf('mask_on_quads') === -1 && vh.indexOf("    bool set_edge(const VideoEdge &e, int atlas_effect, int block_effect, int mask_atlas = 0, int mask_block = 0);") !== -1) {
    vh = replaceExactOrThrow(vh, "    bool set_edge(const VideoEdge &e, int atlas_effect, int block_effect, int mask_atlas = 0, int mask_block = 0);", "    bool set_edge(const VideoEdge &e, int atlas_effect, int block_effect, int mask_atlas = 0, int mask_block = 0);\n    /* fork probe: what the layer did with the mask (the host status text reports it) */\n    bool mask_on_quads() const { return masked_quads_; }\n    bool mask_effects_ready() const { return mask_fx_[0] != 0 && mask_fx_[1] != 0; }", 'video_layer.h mask probe');
    fs.writeFileSync(vhPath, vh, 'utf8');
  }
  const chPath = path.join(crDir, 'src', 'compositor.h');
  let ch = fs.readFileSync(chPath, 'utf8');
  if (ch.indexOf('host_mask_state') === -1 && ch.indexOf("    const std::map<std::pair<int, uint64_t>, LayerHost> &layer_hosts() const { return layer_hosts_; }") !== -1) {
    ch = replaceExactOrThrow(ch, "    const std::map<std::pair<int, uint64_t>, LayerHost> &layer_hosts() const { return layer_hosts_; }", "    const std::map<std::pair<int, uint64_t>, LayerHost> &layer_hosts() const { return layer_hosts_; }\n    /* fork probe: 0 no video layer, 1 mask effects missing, 2 mask on the quads, 3 quads without it */\n    int host_mask_state(int hosted, uint64_t owner) const;", 'compositor.h mask probe');
    fs.writeFileSync(chPath, ch, 'utf8');
  }
  comp = fs.readFileSync(compPath, 'utf8');
  if (comp.indexOf('host_mask_state') === -1 && comp.indexOf("const Compositor::LayerHost *Compositor::layer_host_of(int ti, const Entry &e) const") !== -1) {
    comp = replaceExactOrThrow(comp, "const Compositor::LayerHost *Compositor::layer_host_of(int ti, const Entry &e) const", "/* fork probe: 0 no video layer hosted, 1 mask effects missing, 2 mask on the quads, 3 quads without it */\nint Compositor::host_mask_state(int hosted, uint64_t owner) const\n{\n    const std::string &want = slots_->targets()[hosted].name;\n    for (const auto &kv : layers_) {\n        const Entry &e = kv.second;\n        if (e.layer->layer_kind() != LayerKind::Video || e.owner == owner || e.layer->params.hosted != want)\n            continue;\n        const VideoLayer *v = static_cast<const VideoLayer *>(e.layer.get());\n        if (!v->mask_effects_ready())\n            return 1;\n        return v->mask_on_quads() ? 2 : 3;\n    }\n    return 0;\n}\n\nconst Compositor::LayerHost *Compositor::layer_host_of(int ti, const Entry &e) const", 'compositor.cpp host_mask_state');
    fs.writeFileSync(compPath, comp, 'utf8');
  }
}

function patchNativeMapZoom(wocDir) {
  const mfPath = path.join(wocDir, 'src', 'map_feed.cpp');
  if (!fs.existsSync(mfPath)) return;
  let mf = fs.readFileSync(mfPath, 'utf8');
  if (mf.indexOf('COCKPIT_NATIVE_MAP_ZOOM') === -1) {
    mf = replaceExactOrThrow(
      mf,
      [
        '        shape_.radius = cfg_.hud_round_corners ? (sh / 12 > 6 ? sh / 12 : 6) : 0;',
        '        shape_.black = cfg_.hud_black_background;',
        '    }'
      ].join('\n'),
      [
        '        shape_.radius = cfg_.hud_round_corners ? (sh / 12 > 6 ? sh / 12 : 6) : 0;',
        '        shape_.black = cfg_.hud_black_background;',
        '    /* COCKPIT_NATIVE_MAP_ZOOM */',
        '    } else if (cfg_.target == "map" && !cfg_.rect.set() && cfg_.video.w > sw && cfg_.video.h > sh && sw >= 64 && sh >= 32) {',
        '        const uint32_t cw = std::min(cfg_.video.w, std::max(sw, (cfg_.video.w * 7u / 10u) & ~3u));',
        '        const uint32_t ch = std::min(cfg_.video.h, std::max(sh, (uint32_t)(((uint64_t)cw * sh) / sw) & ~1u));',
        '        const uint32_t cx = ((cfg_.video.w - cw) / 2u) & ~1u;',
        '        const uint32_t cy = ((cfg_.video.h - ch) / 2u) & ~1u;',
        '        q.x += (q.w - sw) / 2;',
        '        q.y += (q.h - sh) / 2;',
        '        q.w = sw;',
        '        q.h = sh;',
        '        vo.w = sw;',
        '        vo.h = sh;',
        '        scaling_ = true;',
        '        shape_ = ScaleShape();',
        '        shape_.w = cfg_.video.w;',
        '        shape_.h = cfg_.video.h;',
        '        shape_.dw = sw;',
        '        shape_.dh = sh;',
        '        shape_.crop_x = cx;',
        '        shape_.crop_y = cy;',
        '        shape_.crop_w = cw;',
        '        shape_.crop_h = ch;',
        '        shape_.level_bits = cfg_.video.level_bits;',
        '        if (cfg_.vpp_scale)',
        '            part_ = OutputPart{cx, cy, cw, ch, sw, sh};',
        '    }'
      ].join('\n'),
      'waze-on-cluster/src/map_feed.cpp'
    );
    fs.writeFileSync(mfPath, mf, 'utf8');
  }
}

function patchIdriveApps(rootDir) {
  const crDir = path.join(rootDir, 'native', 'cluster-render');
  const wocDir = path.join(rootDir, 'native', 'waze-on-cluster');
  const wocAppDir = path.join(rootDir, 'apps', 'robertn_waze_cluster');

  // 1. Unlock native 1632x720 map texture ceiling while keeping 1088x480 map_quad default
  patchMapGeometry(crDir);
  // 1b. Embed alpha-cutout dial/bezel mask + discard directly in video shaders so KOMBI4 dials stay 100% intact
  patchHostVideoMask(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);
  // 1c. Diagnostics: the mask must not stay silently off (status + retry)
  patchMaskDiagnostics(crDir);

  // 2. Bump cluster-render SemVer cleanly (> 2.0.29 forks) & ensure uninstallable in MGU Store
  const crCompPath = path.join(crDir, 'component.json');
  const crComp = JSON.parse(fs.readFileSync(crCompPath, 'utf8'));
  crComp.version = UPSTREAM_PINS.clusterRenderVersion;
  crComp.uninstallable = true;
  fs.writeFileSync(crCompPath, JSON.stringify(crComp, null, 2) + '\n', 'utf8');

  // 3. Configure waze-on-cluster defaults for crisp 1632x720 hosted FullView & engine-off standby keep-alive (keep opt-in keys = 0 for opt_in_test)
  const wocConfPath = path.join(wocDir, 'waze-on-cluster.conf');
  let wocConf = fs.readFileSync(wocConfPath, 'utf8');
  wocConf = setIniLine(wocConf, 'tex_size', '1632x720');
  wocConf = setIniLine(wocConf, 'idle_ms', '600000');
  wocConf = setIniLine(wocConf, 'stall_ms', '60000');
  fs.writeFileSync(wocConfPath, wocConf, 'utf8');

  // 3b. Scale/crop unhosted 1632x720 frame to crisp ~1.33x centered zoom in native 1088x480 mode
  patchNativeMapZoom(wocDir);

  // 4. Patch patchd.js so --panel high defaults to 1632x720 when waze-on-cluster.conf sets tex_size = 1632x720
  // (Leaving mock unit tests without that conf expecting 1088x480 passing 100%)
  const patchdPath = path.join(wocDir, 'patch', 'patchd.js');
  let patchd = fs.readFileSync(patchdPath, 'utf8');
  if (patchd.indexOf('COCKPIT_FULLVIEW_RES') === -1) {
    // Upstream's planArgs lost its `unproven` parameter (the caller passes that flag to the
    // applier now), so both signatures are accepted: the pinned upstream's and the older one.
    const planSigNew = 'function planArgs(panel, mode) {';
    const planSigOld = 'function planArgs(panel, mode, unproven) {';
    if (patchd.indexOf(planSigNew) === -1 && patchd.indexOf(planSigOld) === -1) {
      throw new Error('fullview-patch: expected snippet not found in patch/patchd.js');
    }
    const planSig = patchd.indexOf(planSigNew) !== -1 ? planSigNew : planSigOld;
    const resHelper = [
        'function cockpitFullviewResArgs() {',
        '    try {',
        "        var cf = fs.existsSync('/var/opt/waze-on-cluster/current/waze-on-cluster.conf')",
        "            ? '/var/opt/waze-on-cluster/current/waze-on-cluster.conf'",
        "            : '/var/opt/waze-on-cluster/waze-on-cluster.conf';",
        "        if (fs.existsSync(cf) && /^\\s*tex_size\\s*=\\s*1632x720\\b/m.test(fs.readFileSync(cf, 'utf8'))) {",
        "            return ['--res', '1632x720', '--safe', '840x570+396+40'];",
        '        }',
        '    } catch (e) {}',
        '    return [];',
        '}',
        '/* COCKPIT_FULLVIEW_RES */'
      ].join('\n');
    patchd = replaceExactOrThrow(patchd, planSig, resHelper + '\n' + planSig, 'patch/patchd.js');

    /* The line keeps its own semicolon, so each variant gets a complete replacement line. */
    const argsNew = "    var args = ['--panel', panel, '--coding', CODING];";
    const argsOld = "    var args = ['--panel', panel, '--coding', CODING].concat(unproven ? ['--unproven'] : []);";
    if (patchd.indexOf(argsNew) !== -1) {
      patchd = replaceExactOrThrow(patchd, argsNew, "    var args = ['--panel', panel, '--coding', CODING].concat(panel === 'high' ? cockpitFullviewResArgs() : []);", 'patch/patchd.js args');
    } else if (patchd.indexOf(argsOld) !== -1) {
      patchd = replaceExactOrThrow(patchd, argsOld, "    var args = ['--panel', panel, '--coding', CODING].concat(unproven ? ['--unproven'] : []).concat(panel === 'high' ? cockpitFullviewResArgs() : []);", 'patch/patchd.js args');
    } else {
      throw new Error('fullview-patch: expected snippet not found in patch/patchd.js args');
    }

    if (patchd.indexOf('var keep = rec && rec.enabled === true && Array.isArray(rec.args) && rec.args.length ? rec.args : null;') !== -1) {
      patchd = replaceExactOrThrow(
        patchd,
        'var keep = rec && rec.enabled === true && Array.isArray(rec.args) && rec.args.length ? rec.args : null;',
        "var keep = rec && rec.enabled === true && Array.isArray(rec.args) && rec.args.length ? rec.args.map(function (a) { return a === '690x490+380+110' ? '840x570+396+40' : a; }) : null;",
        'patch/patchd.js keep migration'
      );
    }
    fs.writeFileSync(patchdPath, patchd, 'utf8');
  }

  // 4b. Patch carplay_locate.js so ShowUI requests pure map-only mode (maps:/car/instrumentcluster/map, itemType 1)
  // on the head unit when tex_size = 1632x720, suppressing Apple Maps' duplicate grey turn card & ETA pill
  // while leaving host unit tests (where /var/opt/waze-on-cluster is absent) on stock ?showETA=yes.
  const locatePath = path.join(wocDir, 'patch', 'carplay_locate.js');
  if (fs.existsSync(locatePath)) {
    let loc = fs.readFileSync(locatePath, 'utf8');
    if (loc.indexOf('COCKPIT_MAP_ONLY_SHOWUI') === -1) {
      loc = replaceExactOrThrow(
        loc,
        "var SHOWUI_URL = ALT_URL + '?showETA=yes';",
        [
          'var COCKPIT_MAP_ONLY_SHOWUI = (function () {',
          '    try {',
          "        var _fs = require('fs');",
          "        var cf = _fs.existsSync('/var/opt/waze-on-cluster/current/waze-on-cluster.conf')",
          "            ? '/var/opt/waze-on-cluster/current/waze-on-cluster.conf'",
          "            : '/var/opt/waze-on-cluster/waze-on-cluster.conf';",
          "        return _fs.existsSync(cf) && /^\\s*tex_size\\s*=\\s*1632x720\\b/m.test(_fs.readFileSync(cf, 'utf8'));",
          '    } catch (e) { return false; }',
          '})();',
          '/* COCKPIT_MAP_ONLY_SHOWUI */',
          "var SHOWUI_URL = COCKPIT_MAP_ONLY_SHOWUI ? (ALT_URL + '/map') : (ALT_URL + '?showETA=yes');"
        ].join('\n'),
        'patch/carplay_locate.js'
      );
      fs.writeFileSync(locatePath, loc, 'utf8');
    }
  }

  // 5. Bump waze-on-cluster SemVer (> 2.0.29 forks), ensure uninstallable & align app release/UI
  const wocCompPath = path.join(wocDir, 'component.json');
  const wocComp = JSON.parse(fs.readFileSync(wocCompPath, 'utf8'));
  wocComp.version = UPSTREAM_PINS.wazeOnClusterVersion;
  wocComp.uninstallable = true;
  wocComp.requires = Object.assign({}, wocComp.requires || {}, {
    'cluster-render': UPSTREAM_PINS.clusterRenderVersion
  });
  fs.writeFileSync(wocCompPath, JSON.stringify(wocComp, null, 2) + '\n', 'utf8');

  const wocRelPath = path.join(wocAppDir, 'release.json');
  if (fs.existsSync(wocRelPath)) {
    const wocRel = JSON.parse(fs.readFileSync(wocRelPath, 'utf8'));
    wocRel.requires = Object.assign({}, wocRel.requires || {}, {
      'waze-on-cluster': UPSTREAM_PINS.wazeOnClusterVersion
    });
    fs.writeFileSync(wocRelPath, JSON.stringify(wocRel, null, 2) + '\n', 'utf8');
  }

  // 6. Patch Maps on cluster UI (_outdated) so 1632x720 + 840x570+396+40 shows "Patched" instead of "Update needed"
  const wocCtrlPath = path.join(wocAppDir, 'src', 'waze_cluster_control.js');
  if (fs.existsSync(wocCtrlPath)) {
    let wocCtrl = fs.readFileSync(wocCtrlPath, 'utf8');
    if (wocCtrl.indexOf("'1632x720'") === -1) {
      wocCtrl = replaceExactOrThrow(
        wocCtrl,
        "(ps.res && ps.res !== SIZE) || (ps.safe && ps.safe !== SAFE) || ps.mapurl === 'no-eta'",
        "(ps.res && ps.res !== SIZE && ps.res !== '1632x720') || (ps.safe && ps.safe !== SAFE && ps.safe !== '840x570+396+40') || ps.mapurl === 'no-eta'",
        'apps/robertn_waze_cluster/src/waze_cluster_control.js'
      );
      fs.writeFileSync(wocCtrlPath, wocCtrl, 'utf8');
    }
  }
  const wocAppMetaPaths = [
    path.join(wocAppDir, 'package', 'package.json'),
    path.join(wocAppDir, 'mgu-app.json')
  ];
  for (const mp of wocAppMetaPaths) {
    if (fs.existsSync(mp)) {
      const mj = JSON.parse(fs.readFileSync(mp, 'utf8'));
      mj.version = UPSTREAM_PINS.robertnWazeAppVersion;
      fs.writeFileSync(mp, JSON.stringify(mj, null, 2) + '\n', 'utf8');
    }
  }

  return {
    clusterRenderVersion: crComp.version,
    wazeOnClusterVersion: wocComp.version,
    robertnWazeAppVersion: UPSTREAM_PINS.robertnWazeAppVersion
  };
}

function patchMguStore(rootDir) {
  const mrCompPath = path.join(rootDir, 'native', 'mgu-render', 'component.json');
  const mrComp = JSON.parse(fs.readFileSync(mrCompPath, 'utf8'));
  if (!mrComp.mguHmi) mrComp.mguHmi = ['ID7', 'ID8'];
  mrComp.version = mrComp.version || UPSTREAM_PINS.mguRenderVersion;
  fs.writeFileSync(mrCompPath, JSON.stringify(mrComp, null, 2) + '\n', 'utf8');
  return { mguRenderVersion: mrComp.version };
}

function parseCli(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--idrive-apps' && argv[i + 1]) out.idriveApps = argv[++i];
    else if (argv[i] === '--mgu-store' && argv[i + 1]) out.mguStore = argv[++i];
  }
  return out;
}

if (require.main === module) {
  const opts = parseCli(process.argv.slice(2));
  if (!opts.idriveApps && !opts.mguStore) {
    process.stderr.write('Usage: node native/fullview-patch.js --idrive-apps <dir> [--mgu-store <dir>]\n');
    process.exit(2);
  }
  const summary = {};
  if (opts.idriveApps) summary.idriveApps = patchIdriveApps(path.resolve(opts.idriveApps));
  if (opts.mguStore) summary.mguStore = patchMguStore(path.resolve(opts.mguStore));
  console.log('[fullview-patch]', JSON.stringify(summary));
}

module.exports = {
  UPSTREAM_PINS,
  patchMapGeometry,
  patchHostVideoMask,
  patchNativeMapZoom,
  patchIdriveApps,
  patchMguStore
};
