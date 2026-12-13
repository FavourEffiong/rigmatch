<?php
/**
 * Plugin Name: RigMatch
 * Description: Show a RigMatch compatibility card in a post. The check runs in the visitor's browser.
 * Version: 0.4.0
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

function rigmatch_choice($value, $allowed, $fallback) {
    return in_array($value, $allowed, true) ? $value : $fallback;
}

function rigmatch_look($overrides = array()) {
    $theme = rigmatch_choice(get_option('rigmatch_theme', 'dark'), array('dark', 'light'), 'dark');
    $tone = rigmatch_choice(get_option('rigmatch_tone', 'lime'), array('lime', 'blue', 'amber', 'rose'), 'lime');
    $detail = rigmatch_choice(get_option('rigmatch_detail', 'full'), array('full', 'compact'), 'full');
    if (!empty($overrides['theme'])) {
        $theme = rigmatch_choice($overrides['theme'], array('dark', 'light'), $theme);
    }
    if (!empty($overrides['tone'])) {
        $tone = rigmatch_choice($overrides['tone'], array('lime', 'blue', 'amber', 'rose'), $tone);
    }
    if (!empty($overrides['detail'])) {
        $detail = rigmatch_choice($overrides['detail'], array('full', 'compact'), $detail);
    }
    return array(
        'data-theme' => $theme,
        'data-tone' => $tone,
        'data-detail' => $detail,
    );
}

function rigmatch_script($attrs) {
    $html = '<script src="' . esc_url('https://favoureffiong.github.io/rigmatch/embed.js') . '"';
    foreach ($attrs as $name => $value) {
        if ($value === '' || $value === null) {
            continue;
        }
        $html .= ' ' . $name . '="' . esc_attr($value) . '"';
    }
    return $html . '></script>';
}

function rigmatch_markup($id, $ids, $overrides = array()) {
    $attrs = rigmatch_look($overrides);
    $ids = rigmatch_clean_ids($ids);
    $id = rigmatch_clean_id($id);
    if ($ids !== '') {
        $attrs['data-ids'] = $ids;
    } elseif ($id !== '') {
        $attrs['data-id'] = $id;
    }
    return rigmatch_script($attrs);
}

function rigmatch_shortcode($atts) {
    $atts = shortcode_atts(array(
        'id' => '',
        'ids' => '',
        'theme' => '',
        'tone' => '',
        'detail' => '',
    ), $atts, 'rigmatch');
    return rigmatch_markup($atts['id'], $atts['ids'], $atts);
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
        '0.4.0',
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
    $place = get_option('rigmatch_place', 'end') === 'start' ? 'start' : 'end';
    if ($pick === 'fixed') {
        $card = rigmatch_markup(get_option('rigmatch_fixed', ''), '');
    } elseif ($pick === 'search') {
        $card = rigmatch_markup('', '');
    } else {
        $attrs = rigmatch_look();
        $attrs['data-text'] = wp_strip_all_tags(get_the_title());
        $card = rigmatch_script($attrs);
    }
    if ($place === 'start') {
        return $card . $content;
    }
    return $content . $card;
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

function rigmatch_sanitize_theme($value) {
    return rigmatch_choice($value, array('dark', 'light'), 'dark');
}

function rigmatch_sanitize_tone($value) {
    return rigmatch_choice($value, array('lime', 'blue', 'amber', 'rose'), 'lime');
}

function rigmatch_sanitize_detail($value) {
    return rigmatch_choice($value, array('full', 'compact'), 'full');
}

function rigmatch_sanitize_place($value) {
    return $value === 'start' ? 'start' : 'end';
}

function rigmatch_register_settings() {
    register_setting('rigmatch', 'rigmatch_auto', array('sanitize_callback' => 'rigmatch_sanitize_flag', 'default' => '1'));
    register_setting('rigmatch', 'rigmatch_where', array('sanitize_callback' => 'rigmatch_sanitize_where', 'default' => 'posts'));
    register_setting('rigmatch', 'rigmatch_pick', array('sanitize_callback' => 'rigmatch_sanitize_pick', 'default' => 'title'));
    register_setting('rigmatch', 'rigmatch_fixed', array('sanitize_callback' => 'rigmatch_clean_id', 'default' => 'cyberpunk'));
    register_setting('rigmatch', 'rigmatch_theme', array('sanitize_callback' => 'rigmatch_sanitize_theme', 'default' => 'dark'));
    register_setting('rigmatch', 'rigmatch_tone', array('sanitize_callback' => 'rigmatch_sanitize_tone', 'default' => 'lime'));
    register_setting('rigmatch', 'rigmatch_detail', array('sanitize_callback' => 'rigmatch_sanitize_detail', 'default' => 'full'));
    register_setting('rigmatch', 'rigmatch_place', array('sanitize_callback' => 'rigmatch_sanitize_place', 'default' => 'end'));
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
    $theme = get_option('rigmatch_theme', 'dark');
    $tone = get_option('rigmatch_tone', 'lime');
    $detail = get_option('rigmatch_detail', 'full');
    $place = get_option('rigmatch_place', 'end');
    ?>
    <div class="wrap">
        <h1>RigMatch</h1>
        <p>Automatic cards are on after you activate the plugin. This page also sets the look for cards you add with the block or the shortcode. The check still runs in the visitor's browser. A post that already contains a RigMatch card is left alone.</p>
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
                    <th scope="row">Automatic position</th>
                    <td>
                        <select name="rigmatch_place">
                            <option value="end" <?php selected($place, 'end'); ?>>End of the post</option>
                            <option value="start" <?php selected($place, 'start'); ?>>Start of the post</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Card</th>
                    <td>
                        <select name="rigmatch_detail">
                            <option value="full" <?php selected($detail, 'full'); ?>>Full, with the requirement lines</option>
                            <option value="compact" <?php selected($detail, 'compact'); ?>>Compact, status and summary</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Background</th>
                    <td>
                        <select name="rigmatch_theme">
                            <option value="dark" <?php selected($theme, 'dark'); ?>>Dark</option>
                            <option value="light" <?php selected($theme, 'light'); ?>>Light</option>
                        </select>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Accent</th>
                    <td>
                        <select name="rigmatch_tone">
                            <option value="lime" <?php selected($tone, 'lime'); ?>>Lime</option>
                            <option value="blue" <?php selected($tone, 'blue'); ?>>Blue</option>
                            <option value="amber" <?php selected($tone, 'amber'); ?>>Amber</option>
                            <option value="rose" <?php selected($tone, 'rose'); ?>>Rose</option>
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
