#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Minecraft Bot コマンド入力ダイアログ
Python GUIでコマンドを入力・管理する
"""

import tkinter as tk
from tkinter import ttk, messagebox, scrolledtext
import json
import os
import requests
import threading
from datetime import datetime
from typing import List, Dict

class CommandDialog:
    def __init__(self, bot_url='http://localhost:3000'):
        self.bot_url = bot_url
        self.history_file = 'command_history.json'
        self.command_history = self.load_history()
        
        # GUIの初期化
        self.root = tk.Tk()
        self.root.title('Minecraft Bot コマンド入力')
        self.root.geometry('800x600')
        self.root.resizable(True, True)
        
        self.setup_ui()
        self.update_history_list()
        
        # 定期的にステータスを確認
        self.check_status()
        
    def load_history(self) -> List[Dict]:
        """履歴を読み込み"""
        if os.path.exists(self.history_file):
            try:
                with open(self.history_file, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except Exception as e:
                print(f'履歴読み込みエラー: {e}')
        return []
    
    def save_history(self):
        """履歴を保存"""
        try:
            with open(self.history_file, 'w', encoding='utf-8') as f:
                json.dump(self.command_history, f, ensure_ascii=False, indent=2)
        except Exception as e:
            messagebox.showerror('エラー', f'履歴保存エラー: {e}')
    
    def add_to_history(self, command: str):
        """コマンドを履歴に追加"""
        if not command.strip():
            return
        
        # 既存のコマンドを検索
        existing_index = None
        for i, item in enumerate(self.command_history):
            if item.get('command') == command:
                existing_index = i
                break
        
        if existing_index is not None:
            # 既存のコマンドの使用回数と最終使用日時を更新
            item = self.command_history.pop(existing_index)
            item['useCount'] = item.get('useCount', 0) + 1
            item['lastUsed'] = datetime.now().isoformat()
            self.command_history.insert(0, item)
        else:
            # 新しいコマンドを追加
            self.command_history.insert(0, {
                'command': command,
                'useCount': 1,
                'lastUsed': datetime.now().isoformat(),
                'createdAt': datetime.now().isoformat()
            })
        
        # 履歴を最大100件に制限
        if len(self.command_history) > 100:
            self.command_history = self.command_history[:100]
        
        self.save_history()
        self.update_history_list()
    
    def setup_ui(self):
        """UIをセットアップ"""
        # メインフレーム
        main_frame = ttk.Frame(self.root, padding="10")
        main_frame.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(0, weight=1)
        main_frame.columnconfigure(1, weight=1)
        main_frame.rowconfigure(1, weight=1)
        
        # タイトル
        title_label = ttk.Label(main_frame, text='Minecraft Bot コマンド入力', 
                               font=('Arial', 16, 'bold'))
        title_label.grid(row=0, column=0, columnspan=2, pady=(0, 10))
        
        # 左側: コマンド入力
        left_frame = ttk.LabelFrame(main_frame, text='コマンド入力', padding="10")
        left_frame.grid(row=1, column=0, sticky=(tk.W, tk.E, tk.N, tk.S), padx=(0, 5))
        left_frame.columnconfigure(0, weight=1)
        
        # コマンド入力欄
        ttk.Label(left_frame, text='コマンド:').grid(row=0, column=0, sticky=tk.W, pady=(0, 5))
        self.command_entry = ttk.Entry(left_frame, width=40)
        self.command_entry.grid(row=1, column=0, sticky=(tk.W, tk.E), pady=(0, 5))
        self.command_entry.bind('<Return>', lambda e: self.send_command())
        
        # 送信ボタン
        send_button = ttk.Button(left_frame, text='送信', command=self.send_command)
        send_button.grid(row=2, column=0, pady=(0, 10))
        
        # 履歴クリアボタン
        clear_button = ttk.Button(left_frame, text='履歴をクリア', command=self.clear_history)
        clear_button.grid(row=3, column=0, pady=(0, 10))
        
        # ステータス表示
        status_frame = ttk.LabelFrame(left_frame, text='ステータス', padding="10")
        status_frame.grid(row=4, column=0, sticky=(tk.W, tk.E), pady=(10, 0))
        
        self.status_label = ttk.Label(status_frame, text='接続中...', foreground='blue')
        self.status_label.grid(row=0, column=0, sticky=tk.W)
        
        # 右側: 履歴
        right_frame = ttk.LabelFrame(main_frame, text='コマンド履歴（最近使用したものが上）', padding="10")
        right_frame.grid(row=1, column=1, sticky=(tk.W, tk.E, tk.N, tk.S))
        right_frame.columnconfigure(0, weight=1)
        right_frame.rowconfigure(0, weight=1)
        
        # 履歴リスト
        history_frame = ttk.Frame(right_frame)
        history_frame.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        history_frame.columnconfigure(0, weight=1)
        history_frame.rowconfigure(0, weight=1)
        
        # スクロール可能なリストボックス
        scrollbar = ttk.Scrollbar(history_frame)
        scrollbar.grid(row=0, column=1, sticky=(tk.N, tk.S))
        
        self.history_listbox = tk.Listbox(history_frame, yscrollcommand=scrollbar.set, 
                                          selectmode=tk.SINGLE, font=('Consolas', 10))
        self.history_listbox.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        self.history_listbox.bind('<Double-Button-1>', lambda e: self.select_from_history())
        self.history_listbox.bind('<Return>', lambda e: self.select_from_history())
        
        scrollbar.config(command=self.history_listbox.yview)
        
        # 履歴選択ボタン
        select_button = ttk.Button(right_frame, text='選択したコマンドを実行', 
                                  command=self.select_from_history)
        select_button.grid(row=1, column=0, pady=(10, 0))
        
        # ログ表示エリア
        log_frame = ttk.LabelFrame(main_frame, text='ログ', padding="10")
        log_frame.grid(row=2, column=0, columnspan=2, sticky=(tk.W, tk.E, tk.N, tk.S), pady=(10, 0))
        log_frame.columnconfigure(0, weight=1)
        log_frame.rowconfigure(0, weight=1)
        
        self.log_text = scrolledtext.ScrolledText(log_frame, height=8, font=('Consolas', 9))
        self.log_text.grid(row=0, column=0, sticky=(tk.W, tk.E, tk.N, tk.S))
        self.log_text.config(state=tk.DISABLED)
    
    def update_history_list(self):
        """履歴リストを更新"""
        self.history_listbox.delete(0, tk.END)
        
        # 最近使用した順にソート
        sorted_history = sorted(self.command_history, 
                              key=lambda x: x.get('lastUsed', ''), 
                              reverse=True)
        
        for item in sorted_history[:50]:  # 最大50件表示
            command = item.get('command', '')
            use_count = item.get('useCount', 1)
            last_used = item.get('lastUsed', '')
            
            if last_used:
                try:
                    dt = datetime.fromisoformat(last_used.replace('Z', '+00:00'))
                    last_used_str = dt.strftime('%Y/%m/%d %H:%M')
                except:
                    last_used_str = last_used
            else:
                last_used_str = '未使用'
            
            display_text = f"{command[:40]:<40} (使用: {use_count}回, 最終: {last_used_str})"
            self.history_listbox.insert(tk.END, display_text)
    
    def select_from_history(self):
        """履歴から選択したコマンドを実行"""
        selection = self.history_listbox.curselection()
        if not selection:
            messagebox.showinfo('情報', '履歴からコマンドを選択してください')
            return
        
        index = selection[0]
        sorted_history = sorted(self.command_history, 
                              key=lambda x: x.get('lastUsed', ''), 
                              reverse=True)
        
        if index < len(sorted_history):
            command = sorted_history[index].get('command', '')
            self.command_entry.delete(0, tk.END)
            self.command_entry.insert(0, command)
            self.send_command()
    
    def send_command(self):
        """コマンドを送信"""
        command = self.command_entry.get().strip()
        if not command:
            messagebox.showwarning('警告', 'コマンドを入力してください')
            return
        
        # 履歴に追加
        self.add_to_history(command)
        
        # 別スレッドで送信
        thread = threading.Thread(target=self._send_command_thread, args=(command,))
        thread.daemon = True
        thread.start()
        
        # 入力欄をクリア
        self.command_entry.delete(0, tk.END)
        self.log_message(f'コマンド送信: {command}')
    
    def _send_command_thread(self, command: str):
        """コマンド送信スレッド"""
        try:
            response = requests.post(
                f'{self.bot_url}/command',
                json={'command': command, 'username': 'python_dialog'},
                timeout=5
            )
            
            if response.status_code == 200:
                result = response.json()
                self.root.after(0, lambda: self.log_message(f'✓ 送信成功: {command}'))
            else:
                self.root.after(0, lambda: self.log_message(f'✗ 送信失敗: {response.status_code}'))
        except requests.exceptions.ConnectionError:
            self.root.after(0, lambda: self.log_message(f'✗ 接続エラー: Botサーバーに接続できません'))
            self.root.after(0, lambda: self.status_label.config(text='接続エラー', foreground='red'))
        except Exception as e:
            self.root.after(0, lambda: self.log_message(f'✗ エラー: {str(e)}'))
    
    def clear_history(self):
        """履歴をクリア"""
        if messagebox.askyesno('確認', '本当に履歴をクリアしますか？'):
            self.command_history = []
            self.save_history()
            self.update_history_list()
            self.log_message('履歴をクリアしました')
    
    def log_message(self, message: str):
        """ログにメッセージを追加"""
        timestamp = datetime.now().strftime('%Y/%m/%d %H:%M:%S')
        log_entry = f'[{timestamp}] {message}\n'
        
        self.log_text.config(state=tk.NORMAL)
        self.log_text.insert(tk.END, log_entry)
        self.log_text.see(tk.END)
        self.log_text.config(state=tk.DISABLED)
    
    def check_status(self):
        """Botのステータスを確認"""
        def check():
            try:
                response = requests.get(f'{self.bot_url}/status', timeout=2)
                if response.status_code == 200:
                    data = response.json()
                    status_text = f"接続中 - Bot: {data.get('bot', 'unknown')}"
                    self.status_label.config(text=status_text, foreground='green')
                else:
                    self.status_label.config(text='接続エラー', foreground='red')
            except:
                self.status_label.config(text='接続エラー', foreground='red')
            
            # 5秒後に再確認
            self.root.after(5000, check)
        
        check()
    
    def run(self):
        """アプリケーションを実行"""
        self.root.mainloop()

if __name__ == '__main__':
    import sys
    
    # コマンドライン引数からURLを取得
    bot_url = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000'
    
    app = CommandDialog(bot_url=bot_url)
    app.run()

