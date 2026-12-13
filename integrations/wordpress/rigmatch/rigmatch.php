<?php
/**
 * Plugin Name: RigMatch
 * Description: Show a RigMatch compatibility card in a post. The check runs in the visitor's browser.
 * Version: 0.2.0
 * Author: RigMatch
 * License: MIT
 */

if (!defined('ABSPATH')) {
    exit;
}

function rigmatch_titles() {
    return array(
        'valorant' => 'Valorant',
        'league' => 'League of Legends',
        'minecraft' => 'Minecraft',
        'roblox' => 'Roblox',
        'cs2' => 'Counter-Strike 2',
        'fortnite' => 'Fortnite',
        'gta5' => 'Grand Theft Auto V',
        'rdr2' => 'Red Dead Redemption 2',
        'elden-ring' => 'Elden Ring',
        'bg3' => "Baldur's Gate 3",
        'cyberpunk' => 'Cyberpunk 2077',
        'hogwarts' => 'Hogwarts Legacy',
        'blender' => 'Blender',
        'photoshop' => 'Adobe Photoshop',
        'premiere' => 'Adobe Premiere Pro',
        'resolve' => 'DaVinci Resolve',
        'obs' => 'OBS Studio',
        'fl-studio' => 'FL Studio',
        'audacity' => 'Audacity',
        'vscode' => 'Visual Studio Code',
        'unreal' => 'Unreal Engine 5',
        'kicad' => 'KiCad',
        'libreoffice' => 'LibreOffice',
    );
}

function rigmatch_clean_id($value) {
    $value = strtolower(sanitize_text_field((string) $value));
    if (!preg_match('/^[a-z0-9-]{1,40}$/', $value)) {
        return '';
    }
    return $value;
}

function rigmatch_clean_ids($value) {
    $parts = array();
    foreach (explode(',', (string) $value) as $part) {
        $id = rigmatch_clean_id($part);
        if ($id !== '' && !in_array($id, $parts, true)) {
            $parts[] = $id;
        }
        if (count($parts) >= 8) {
            break;
        }
    }
    return implode(',', $parts);
}

function rigmatch_markup($id, $ids) {
    $src = 'https://favoureffiong.github.io/rigmatch/embed.js';
    $ids = rigmatch_clean_ids($ids);
    $id = rigmatch_clean_id($id);
    if ($ids !== '') {
        return '<script src="' . esc_url($src) . '" data-ids="' . esc_attr($ids) . '"></script>';
    }
    if ($id !== '') {
        return '<script src="' . esc_url($src) . '" data-id="' . esc_attr($id) . '"></script>';
    }
    return '<script src="' . esc_url($src) . '"></script>';
}

function rigmatch_shortcode($atts) {
    $atts = shortcode_atts(array(
        'id' => '',
        'ids' => '',
    ), $atts, 'rigmatch');
    return rigmatch_markup($atts['id'], $atts['ids']);
}
add_shortcode('rigmatch', 'rigmatch_shortcode');

function rigmatch_render_block($attributes) {
    $id = isset($attributes['id']) ? $attributes['id'] : '';
    return rigmatch_markup($id, '');
}

function rigmatch_register_block() {
    $titles = array();
    foreach (rigmatch_titles() as $id => $label) {
        $titles[] = array(
            'value' => $id,
            'label' => $label,
        );
    }
    wp_register_script(
        'rigmatch-block',
        plugins_url('block.js', __FILE__),
        array('wp-blocks', 'wp-element', 'wp-components', 'wp-block-editor'),
        '0.2.0',
        false
    );
    wp_add_inline_script(
        'rigmatch-block',
        'window.rigmatchTitles = ' . wp_json_encode($titles) . ';',
        'before'
    );
    register_block_type(__DIR__, array(
        'render_callback' => 'rigmatch_render_block',
    ));
}
add_action('init', 'rigmatch_register_block');
