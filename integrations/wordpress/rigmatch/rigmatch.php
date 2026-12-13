<?php
/**
 * Plugin Name: RigMatch
 * Description: Show a RigMatch compatibility card in a post. The check runs in the visitor's browser.
 * Version: 0.3.0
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
        '0.3.0',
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

function rigmatch_append_card($content) {
    if (is_admin() || is_feed() || !is_main_query() || !in_the_loop()) {
        return $content;
    }
    if (get_option('rigmatch_auto', '1') !== '1') {
        return $content;
    }
    $where = get_option('rigmatch_where', 'posts');
    if ($where === 'pages' && !is_page()) {
        return $content;
    }
    if ($where === 'both' && !is_singular(array('post', 'page'))) {
        return $content;
    }
    if ($where !== 'pages' && $where !== 'both' && !is_singular('post')) {
        return $content;
    }
    if (strpos($content, 'embed.js') !== false) {
        return $content;
    }
    $pick = get_option('rigmatch_pick', 'title');
    if ($pick === 'fixed') {
        return $content . rigmatch_markup(get_option('rigmatch_fixed', ''), '');
    }
    if ($pick === 'search') {
        return $content . rigmatch_markup('', '');
    }
    $src = 'https://favoureffiong.github.io/rigmatch/embed.js';
    $title = wp_strip_all_tags(get_the_title());
    return $content . '<script src="' . esc_url($src) . '" data-text="' . esc_attr($title) . '"></script>';
}
add_filter('the_content', 'rigmatch_append_card', 20);

function rigmatch_sanitize_flag($value) {
    return $value === '1' ? '1' : '0';
}

function rigmatch_sanitize_where($value) {
    return in_array($value, array('posts', 'pages', 'both'), true) ? $value : 'posts';
}

function rigmatch_sanitize_pick($value) {
    return in_array($value, array('title', 'search', 'fixed'), true) ? $value : 'title';
}

function rigmatch_register_settings() {
    register_setting('rigmatch', 'rigmatch_auto', array('sanitize_callback' => 'rigmatch_sanitize_flag', 'default' => '1'));
    register_setting('rigmatch', 'rigmatch_where', array('sanitize_callback' => 'rigmatch_sanitize_where', 'default' => 'posts'));
    register_setting('rigmatch', 'rigmatch_pick', array('sanitize_callback' => 'rigmatch_sanitize_pick', 'default' => 'title'));
    register_setting('rigmatch', 'rigmatch_fixed', array('sanitize_callback' => 'rigmatch_clean_id', 'default' => 'cyberpunk'));
}
add_action('admin_init', 'rigmatch_register_settings');

function rigmatch_settings_page() {
    if (!current_user_can('manage_options')) {
        return;
    }
    $auto = get_option('rigmatch_auto', '1');
    $where = get_option('rigmatch_where', 'posts');
    $pick = get_option('rigmatch_pick', 'title');
    $fixed = get_option('rigmatch_fixed', 'cyberpunk');
    ?>
    <div class="wrap">
        <h1>RigMatch</h1>
        <p>When this is on, every matching post gets a card at the end. The check still runs in the visitor's browser. A post that already contains a RigMatch card is left alone.</p>
        <form action="options.php" method="post">
            <?php settings_fields('rigmatch'); ?>
            <table class="form-table">
                <tr>
                    <th scope="row">Automatic cards</th>
                    <td>
                        <input type="hidden" name="rigmatch_auto" value="0">
                        <label><input type="checkbox" name="rigmatch_auto" value="1" <?php checked($auto, '1'); ?>> Add a card without editing each post</label>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Show on</th>
                    <td>
                        <select name="rigmatch_where">
                            <option value="posts" <?php selected($where, 'posts'); ?>>Posts</option>
                            <option value="pages" <?php selected($where, 'pages'); ?>>Pages</option>
                            <option value="both" <?php selected($where, 'both'); ?>>Posts and pages</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Which card</th>
                    <td>
                        <select name="rigmatch_pick">
                            <option value="title" <?php selected($pick, 'title'); ?>>Match the post title, otherwise a search</option>
                            <option value="search" <?php selected($pick, 'search'); ?>>Search on every post</option>
                            <option value="fixed" <?php selected($pick, 'fixed'); ?>>One title on every post</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Title when set to one</th>
                    <td>
                        <select name="rigmatch_fixed">
                            <?php foreach (rigmatch_titles() as $id => $label) : ?>
                                <option value="<?php echo esc_attr($id); ?>" <?php selected($fixed, $id); ?>><?php echo esc_html($label); ?></option>
                            <?php endforeach; ?>
                        </select>
                    </td>
                </tr>
            </table>
            <?php submit_button(); ?>
        </form>
        <p>Other site builders can paste this once in the footer code setting. It looks for the article and uses the page title.</p>
        <p><code>&lt;script src="https://favoureffiong.github.io/rigmatch/embed.js" data-auto="article"&gt;&lt;/script&gt;</code></p>
    </div>
    <?php
}

function rigmatch_settings_menu() {
    add_options_page('RigMatch', 'RigMatch', 'manage_options', 'rigmatch', 'rigmatch_settings_page');
}
add_action('admin_menu', 'rigmatch_settings_menu');
